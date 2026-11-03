package com.sems.module.allocation.service;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import com.sems.common.BatchExecutor;
import com.sems.common.BatchResult;
import com.sems.common.BizException;
import com.sems.common.ErrorCode;
import com.sems.common.PageResult;
import com.sems.common.SerialNoGenerator;
import com.sems.config.SemsProperties;
import com.sems.module.allocation.dto.AllocationDetailVO;
import com.sems.module.allocation.dto.AllocationItemVO;
import com.sems.module.allocation.dto.AllocationPayload;
import com.sems.module.allocation.dto.AllocationQuery;
import com.sems.module.allocation.dto.AllocationVO;
import com.sems.module.allocation.dto.CreateAllocationReq;
import com.sems.module.allocation.dto.DispatchReq;
import com.sems.module.allocation.entity.AllocationDetail;
import com.sems.module.allocation.entity.AllocationOrder;
import com.sems.module.allocation.mapper.AllocationDetailMapper;
import com.sems.module.allocation.mapper.AllocationOrderMapper;
import com.sems.module.allocation.rule.AllocationCompleter;
import com.sems.module.station.entity.Station;
import com.sems.module.station.mapper.StationMapper;
import com.sems.security.CurrentUser;
import com.sems.security.DataScopeChecker;
import com.sems.statemachine.BagEvent;
import com.sems.statemachine.BagStateMachine;
import com.sems.statemachine.Operator;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

import java.util.List;

/** 站间调拨（A44~A50，SDS 5.3.5）。袋状态变更只经 BagStateMachine.fire。 */
@Service
public class AllocationService {

    private static final String ENABLED = "ENABLED";

    private final AllocationOrderMapper orderMapper;
    private final AllocationDetailMapper detailMapper;
    private final StationMapper stationMapper;
    private final BagStateMachine machine;
    private final BatchExecutor batchExecutor;
    private final SerialNoGenerator serialNoGenerator;
    private final AllocationCompleter completer;
    private final DataScopeChecker scope;
    private final SemsProperties props;
    private final TransactionTemplate tx;

    public AllocationService(AllocationOrderMapper orderMapper, AllocationDetailMapper detailMapper,
                             StationMapper stationMapper, BagStateMachine machine, BatchExecutor batchExecutor,
                             SerialNoGenerator serialNoGenerator, AllocationCompleter completer,
                             DataScopeChecker scope, SemsProperties props, PlatformTransactionManager txManager) {
        this.orderMapper = orderMapper;
        this.detailMapper = detailMapper;
        this.stationMapper = stationMapper;
        this.machine = machine;
        this.batchExecutor = batchExecutor;
        this.serialNoGenerator = serialNoGenerator;
        this.completer = completer;
        this.scope = scope;
        this.props = props;
        this.tx = new TransactionTemplate(txManager);
    }

    public AllocationVO create(CreateAllocationReq req) {
        if (req.fromStationId().equals(req.toStationId())) {
            throw new BizException(ErrorCode.PARAM_INVALID, "源站与目标站不能相同");
        }
        Station from = requireStation(req.fromStationId());
        Station to = requireStation(req.toStationId());
        if (!ENABLED.equals(from.getStatus()) || !ENABLED.equals(to.getStatus())) {
            throw new BizException(ErrorCode.STATION_DISABLED);
        }

        AllocationOrder order = new AllocationOrder();
        order.setAllocationNo(serialNoGenerator.next("AL", orderMapper::selectMaxAllocationNo));
        order.setFromStationId(req.fromStationId());
        order.setToStationId(req.toStationId());
        order.setPlannedCount(req.plannedCount());
        order.setShippedCount(0);
        order.setReceivedCount(0);
        order.setStatus("CREATED");
        order.setDispatchFinished(false);
        order.setCreatedBy(CurrentUser.require().userId());
        order.setRemark(req.remark());
        order.setVersion(0);
        orderMapper.insert(order);
        return AllocationVO.of(order);
    }

    public PageResult<AllocationVO> list(AllocationQuery q) {
        Long scopeStation = scope.stationScopeOrNull();
        Long stationId = scopeStation != null ? scopeStation : q.getStationId();

        LambdaQueryWrapper<AllocationOrder> w = new LambdaQueryWrapper<AllocationOrder>()
                .eq(q.getStatus() != null, AllocationOrder::getStatus, q.getStatus())
                .orderByDesc(AllocationOrder::getCreatedAt)
                .orderByDesc(AllocationOrder::getId);
        if (stationId != null) {
            w.and(x -> x.eq(AllocationOrder::getFromStationId, stationId)
                    .or().eq(AllocationOrder::getToStationId, stationId));
        }
        Page<AllocationOrder> page = orderMapper.selectPage(q.toPage(props.getPage().getMaxSize()), w);
        return PageResult.of(page, page.getRecords().stream().map(AllocationVO::of).toList());
    }

    public AllocationDetailVO detail(Long id) {
        AllocationOrder order = requireOrder(id);
        Long scopeStation = scope.stationScopeOrNull();
        if (scopeStation != null && !scopeStation.equals(order.getFromStationId())
                && !scopeStation.equals(order.getToStationId())) {
            throw new BizException(ErrorCode.FORBIDDEN_DATA);
        }
        List<AllocationItemVO> items = detailMapper.selectList(new LambdaQueryWrapper<AllocationDetail>()
                        .eq(AllocationDetail::getAllocationId, id)
                        .orderByAsc(AllocationDetail::getId))
                .stream().map(AllocationItemVO::of).toList();
        return new AllocationDetailVO(AllocationVO.of(order), items);
    }

    /**
     * 逐袋出库（T14）；finish=true 时最后点"出库完成"。bagCodes 为空只允许 finish=true。
     * 出库站归属整单先校验（2002，不逐袋，D-SEC-02）。
     */
    public BatchResult dispatch(Long id, DispatchReq req) {
        AllocationOrder order = requireOrder(id);
        scope.requireOwnStation(order.getFromStationId());
        List<String> codes = req.bagCodes() == null ? List.of() : req.bagCodes();
        if (codes.isEmpty() && !req.finish()) {
            throw new BizException(ErrorCode.PARAM_INVALID, "袋码清单不能为空");
        }

        BatchResult result = BatchResult.of(List.of());
        if (!codes.isEmpty()) {
            batchExecutor.validateCodes(codes);
            Operator op = Operator.of(CurrentUser.require());
            AllocationPayload payload = new AllocationPayload(id);
            result = batchExecutor.run(codes, code -> machine.fire(code, BagEvent.TRANSFER_OUT, op, payload));
        }
        if (req.finish()) {
            finishDispatch(id);
        }
        return result;
    }

    /** 出库完成：至少一只已出库；成功后执行收尾判定，同一事务。 */
    void finishDispatch(Long id) {
        tx.executeWithoutResult(status -> {
            AllocationOrder order = requireOrder(id);
            scope.requireOwnStation(order.getFromStationId());
            if (orderMapper.markDispatchFinished(id) == 0) {
                throw new BizException(ErrorCode.ALLOCATION_INVALID);
            }
            completer.tryComplete(id);
        });
    }

    /** 逐袋核收（T15）。核收站归属整单先校验（2002，不逐袋，D-SEC-02）。 */
    public BatchResult receive(Long id, List<String> bagCodes) {
        AllocationOrder order = requireOrder(id);
        scope.requireOwnStation(order.getToStationId());
        batchExecutor.validateCodes(bagCodes);
        Operator op = Operator.of(CurrentUser.require());
        AllocationPayload payload = new AllocationPayload(id);
        return batchExecutor.run(bagCodes, code -> machine.fire(code, BagEvent.TRANSFER_IN, op, payload));
    }

    /** 仅 CREATED 且无出库明细可取消（A49）。 */
    public void cancel(Long id) {
        requireOrder(id);
        if (orderMapper.cancel(id) == 0) {
            throw new BizException(ErrorCode.ALLOCATION_INVALID);
        }
    }

    /** 逐袋确认在途遗失（T17），需满足 C-05 时限。 */
    public BatchResult lost(Long id, List<String> bagCodes) {
        requireOrder(id);
        batchExecutor.validateCodes(bagCodes);
        Operator op = Operator.of(CurrentUser.require());
        AllocationPayload payload = new AllocationPayload(id);
        return batchExecutor.run(bagCodes, code -> machine.fire(code, BagEvent.CONFIRM_LOST, op, payload));
    }

    private AllocationOrder requireOrder(Long id) {
        AllocationOrder order = orderMapper.selectById(id);
        if (order == null) {
            throw new BizException(ErrorCode.NOT_FOUND);
        }
        return order;
    }

    private Station requireStation(Long id) {
        Station station = stationMapper.selectById(id);
        if (station == null) {
            throw new BizException(ErrorCode.NOT_FOUND);
        }
        return station;
    }
}
