package com.sems.module.bag.service;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.core.metadata.OrderItem;
import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import com.sems.common.BagCodeUtils;
import com.sems.common.BatchExecutor;
import com.sems.common.BatchResult;
import com.sems.common.BizException;
import com.sems.common.ErrorCode;
import com.sems.common.PageResult;
import com.sems.common.SerialNoGenerator;
import com.sems.common.SortWhitelist;
import com.sems.config.SemsProperties;
import com.sems.module.bag.dto.BagDetailVO;
import com.sems.module.bag.dto.BagListQuery;
import com.sems.module.bag.dto.BagListVO;
import com.sems.module.bag.dto.BagTraceVO;
import com.sems.module.bag.dto.BatchCreateReq;
import com.sems.module.bag.dto.BatchCreatedVO;
import com.sems.module.bag.entity.Bag;
import com.sems.module.bag.mapper.BagMapper;
import com.sems.module.bag.mapper.BagQueryMapper;
import com.sems.module.station.entity.Station;
import com.sems.module.station.mapper.StationMapper;
import com.sems.module.station.service.StationService;
import com.sems.security.CurrentUser;
import com.sems.security.DataScopeChecker;
import com.sems.security.LoginUser;
import com.sems.security.Role;
import com.sems.statemachine.BagEvent;
import com.sems.statemachine.BagStateMachine;
import com.sems.statemachine.BagStatus;
import com.sems.statemachine.CreateBagPayload;
import com.sems.statemachine.Operator;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

import java.io.IOException;
import java.io.OutputStream;
import java.time.Clock;
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.locks.ReentrantLock;
import java.util.stream.Collectors;

/** 袋档案：批量建档、台账、扫码查袋、追溯、二维码、入库（SDS 5.4.2~5.4.4）。 */
@Service
public class BagService {

    private static final DateTimeFormatter YYMM = DateTimeFormatter.ofPattern("yyMM");
    private static final int SERIAL_MAX = 99_999;
    private static final Map<String, String> ORDERABLE = Map.of(
            "createdAt", "created_at",
            "bagCode", "bag_code",
            "useCount", "use_count");

    private final BagMapper bagMapper;
    private final BagQueryMapper queryMapper;
    private final StationMapper stationMapper;
    private final StationService stationService;
    private final BagStateMachine stateMachine;
    private final BatchExecutor batchExecutor;
    private final DataScopeChecker dataScope;
    private final SerialNoGenerator serialNoGenerator;
    private final QrCodeService qrCodeService;
    private final TransactionTemplate tx;
    private final Clock clock;
    private final SemsProperties props;

    /** 流水号串行锁，按 spec+yyMM 分锁（SDS 5.4.2）；单实例有效，多实例需改 GET_LOCK。 */
    private final Map<String, ReentrantLock> serialLocks = new ConcurrentHashMap<>();

    public BagService(BagMapper bagMapper, BagQueryMapper queryMapper, StationMapper stationMapper,
                      StationService stationService, BagStateMachine stateMachine, BatchExecutor batchExecutor,
                      DataScopeChecker dataScope, SerialNoGenerator serialNoGenerator, QrCodeService qrCodeService,
                      PlatformTransactionManager txManager, Clock clock, SemsProperties props) {
        this.bagMapper = bagMapper;
        this.queryMapper = queryMapper;
        this.stationMapper = stationMapper;
        this.stationService = stationService;
        this.stateMachine = stateMachine;
        this.batchExecutor = batchExecutor;
        this.dataScope = dataScope;
        this.serialNoGenerator = serialNoGenerator;
        this.qrCodeService = qrCodeService;
        this.tx = new TransactionTemplate(txManager);
        this.clock = clock;
        this.props = props;
    }

    /**
     * 批量建档（T00）。锁包住整个事务：先加锁、事务提交后再释放，避免两个并发请求读到同一最大流水。
     * 任一只失败整批回滚。
     */
    public BatchCreatedVO batchCreate(BatchCreateReq req) {
        int createMax = props.getBag().getCreateMax();
        if (req.count() > createMax) {
            throw new BizException(ErrorCode.PARAM_INVALID, "单批建档不能超过 " + createMax + " 只");
        }
        String yyMM = LocalDate.now(clock).format(YYMM);
        ReentrantLock lock = serialLocks.computeIfAbsent(req.spec() + yyMM, k -> new ReentrantLock());
        lock.lock();
        try {
            return tx.execute(status -> createInTransaction(req, yyMM));
        } finally {
            lock.unlock();
        }
    }

    private BatchCreatedVO createInTransaction(BatchCreateReq req, String yyMM) {
        String prefix = "SJB-" + req.spec() + "-" + yyMM + "-";
        int start = serialOf(queryMapper.selectMaxBagCode(prefix)) + 1;
        if (start + req.count() - 1 > SERIAL_MAX) {
            throw new BizException(ErrorCode.PARAM_INVALID, "本月该规格流水号已用尽");
        }
        String batchNo = serialNoGenerator.next("BB", queryMapper::selectMaxBatchNo);
        Operator op = Operator.of(CurrentUser.require());
        int maxUse = props.getBag().getDefaultMaxUse();

        List<String> codes = new ArrayList<>(req.count());
        for (int i = 0; i < req.count(); i++) {
            String code = BagCodeUtils.build(req.spec(), yyMM, start + i);
            stateMachine.fire(code, BagEvent.CREATE, op,
                    new CreateBagPayload(req.spec(), req.stationId(), maxUse, batchNo));
            codes.add(code);
        }
        return new BatchCreatedVO(batchNo, codes.size(), codes);
    }

    /** 新袋入库（T01），逐袋独立事务，单只失败不影响其余。 */
    public BatchResult stockIn(List<String> bagCodes) {
        batchExecutor.validateCodes(bagCodes);
        Operator op = Operator.of(CurrentUser.require());
        return batchExecutor.run(bagCodes, code -> stateMachine.fire(code, BagEvent.STOCK_IN, op, null));
    }

    /** 台账。站管强制本站。 */
    public PageResult<BagListVO> list(BagListQuery query) {
        Page<Bag> page = query.toPage(props.getPage().getMaxSize());
        page.addOrder(SortWhitelist.resolve(query.getOrderBy(), ORDERABLE));
        Long scope = dataScope.stationScopeOrNull();
        Long stationId = scope != null ? scope : query.getStationId();

        Page<Bag> result = bagMapper.selectPage(page, new LambdaQueryWrapper<Bag>()
                .eq(stationId != null, Bag::getStationId, stationId)
                .eq(query.getStatus() != null, Bag::getStatus, query.getStatus())
                .eq(query.getSpec() != null, Bag::getSpec, query.getSpec())
                .eq(query.getBatchNo() != null, Bag::getBatchNo, query.getBatchNo())
                .eq(query.getBagCode() != null, Bag::getBagCode, query.getBagCode()));

        Map<Long, String> names = stationNames(result.getRecords().stream().map(Bag::getStationId).toList());
        List<BagListVO> records = result.getRecords().stream().map(bag -> {
            BagListVO vo = new BagListVO();
            vo.setId(bag.getId());
            vo.setBagCode(bag.getBagCode());
            vo.setSpec(bag.getSpec());
            vo.setStationId(bag.getStationId());
            vo.setStationName(names.get(bag.getStationId()));
            vo.setStatus(bag.getStatus());
            vo.setUseCount(bag.getUseCount());
            vo.setMaxUseCount(bag.getMaxUseCount());
            vo.setBatchNo(bag.getBatchNo());
            vo.setCreatedAt(bag.getCreatedAt());
            return vo;
        }).toList();
        return PageResult.of(result, records);
    }

    /**
     * 扫码查袋（A21）。平台与本站站管返回完整档案；其余（用户、他站站管）只返回最小信息。
     */
    public BagDetailVO detail(String bagCode) {
        Bag bag = findBag(bagCode);
        Station station = stationMapper.selectById(bag.getStationId());
        LoginUser user = CurrentUser.require();

        BagDetailVO vo = new BagDetailVO();
        vo.setBagCode(bag.getBagCode());
        vo.setSpec(bag.getSpec());
        vo.setStatus(bag.getStatus());
        vo.setStationId(bag.getStationId());
        vo.setStationName(station == null ? null : station.getName());
        vo.setBorrowable(bag.getStatus() == BagStatus.IDLE && station != null
                && StationService.ENABLED.equals(station.getStatus()));

        if (canSeeFull(user, bag)) {
            vo.setId(bag.getId());
            vo.setUseCount(bag.getUseCount());
            vo.setMaxUseCount(bag.getMaxUseCount());
            vo.setBatchNo(bag.getBatchNo());
            vo.setCreatedAt(bag.getCreatedAt());
            vo.setUpdatedAt(bag.getUpdatedAt());
        }
        return vo;
    }

    /** 流转追溯（SDS 5.4.4）。站管仅当袋当前属本站。 */
    public List<BagTraceVO> trace(String bagCode) {
        Bag bag = findBag(bagCode);
        dataScope.requireOwnStation(bag.getStationId());
        return queryMapper.selectTrace(bagCode);
    }

    /** 单袋二维码 PNG。 */
    public byte[] qrcode(String bagCode) {
        Bag bag = findBag(bagCode);
        dataScope.requireOwnStation(bag.getStationId());
        return qrCodeService.png(bagCode);
    }

    /**
     * 批次袋码清单（用于 ZIP）。须在开始写响应流之前完成，以便错误时仍返回 JSON。
     */
    public List<String> batchCodes(String batchNo) {
        List<String> codes = queryMapper.selectCodesByBatch(batchNo);
        if (codes.isEmpty()) {
            throw new BizException(ErrorCode.NOT_FOUND, "批次不存在");
        }
        int createMax = props.getBag().getCreateMax();
        if (codes.size() > createMax) {
            throw new BizException(ErrorCode.PARAM_INVALID, "单批导出不能超过 " + createMax + " 只");
        }
        return codes;
    }

    /** 把批次二维码 ZIP 写入响应流（调用前已完成 batchCodes 校验）。 */
    public void writeBatchZip(List<String> codes, OutputStream out) throws IOException {
        qrCodeService.zip(codes, out);
    }

    private Bag findBag(String bagCode) {
        Bag bag = bagMapper.selectOne(new LambdaQueryWrapper<Bag>().eq(Bag::getBagCode, bagCode));
        if (bag == null) {
            throw new BizException(ErrorCode.NOT_FOUND, "袋不存在");
        }
        return bag;
    }

    private static boolean canSeeFull(LoginUser user, Bag bag) {
        if (user.role() == Role.PLATFORM_ADMIN) {
            return true;
        }
        return user.role() == Role.STATION_ADMIN && Objects.equals(user.stationId(), bag.getStationId());
    }

    private Map<Long, String> stationNames(List<Long> stationIds) {
        Map<Long, String> names = new HashMap<>();
        if (stationIds.isEmpty()) {
            return names;
        }
        List<Long> distinct = stationIds.stream().distinct().collect(Collectors.toList());
        stationMapper.selectBatchIds(distinct).forEach(s -> names.put(s.getId(), s.getName()));
        return names;
    }

    private static int serialOf(String maxBagCode) {
        return maxBagCode == null ? 0 : Integer.parseInt(maxBagCode.substring(11, 16));
    }
}
