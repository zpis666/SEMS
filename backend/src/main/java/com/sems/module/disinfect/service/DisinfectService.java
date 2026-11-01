package com.sems.module.disinfect.service;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import com.sems.common.BatchExecutor;
import com.sems.common.BatchResult;
import com.sems.common.PageResult;
import com.sems.common.SerialNoGenerator;
import com.sems.config.SemsProperties;
import com.sems.module.disinfect.dto.DisinfectBatchVO;
import com.sems.module.disinfect.dto.DisinfectItem;
import com.sems.module.disinfect.dto.DisinfectPayload;
import com.sems.module.disinfect.dto.DisinfectQuery;
import com.sems.module.disinfect.dto.DisinfectRecordVO;
import com.sems.module.disinfect.dto.DisinfectReq;
import com.sems.module.disinfect.dto.DisinfectResult;
import com.sems.module.disinfect.entity.DisinfectRecord;
import com.sems.module.disinfect.mapper.DisinfectRecordMapper;
import com.sems.security.CurrentUser;
import com.sems.security.DataScopeChecker;
import com.sems.statemachine.BagEvent;
import com.sems.statemachine.BagStateMachine;
import com.sems.statemachine.Operator;
import org.springframework.stereotype.Service;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/** 消毒登记与查询（A40、A41，SDS 5.4.5）。 */
@Service
public class DisinfectService {

    private final BagStateMachine machine;
    private final BatchExecutor batchExecutor;
    private final SerialNoGenerator serialNoGenerator;
    private final DisinfectRecordMapper disinfectMapper;
    private final DataScopeChecker scope;
    private final SemsProperties props;

    public DisinfectService(BagStateMachine machine, BatchExecutor batchExecutor,
                            SerialNoGenerator serialNoGenerator, DisinfectRecordMapper disinfectMapper,
                            DataScopeChecker scope, SemsProperties props) {
        this.machine = machine;
        this.batchExecutor = batchExecutor;
        this.serialNoGenerator = serialNoGenerator;
        this.disinfectMapper = disinfectMapper;
        this.scope = scope;
        this.props = props;
    }

    /** 逐袋按结果触发 T09 或 T10；同一请求共用一个批次号。 */
    public DisinfectBatchVO submit(DisinfectReq req) {
        List<String> codes = req.items().stream().map(DisinfectItem::bagCode).toList();
        batchExecutor.validateCodes(codes);

        String batchNo = serialNoGenerator.next("DS", disinfectMapper::selectMaxBatchNo);
        Operator op = Operator.of(CurrentUser.require());
        Map<String, DisinfectItem> byCode = new LinkedHashMap<>();
        req.items().forEach(item -> byCode.put(item.bagCode(), item));

        BatchResult result = batchExecutor.run(codes, code -> {
            DisinfectItem item = byCode.get(code);
            BagEvent event = item.result() == DisinfectResult.PASS
                    ? BagEvent.DISINFECT_PASS : BagEvent.DISINFECT_FAIL;
            DisinfectPayload payload = new DisinfectPayload(batchNo, req.method(), item.result(), item.defectDesc());
            return machine.fire(code, event, op, payload);
        });
        return new DisinfectBatchVO(batchNo, result.total(), result.success(), result.failed(), result.items());
    }

    public PageResult<DisinfectRecordVO> list(DisinfectQuery q) {
        Long scopeStation = scope.stationScopeOrNull();
        Long stationId = scopeStation != null ? scopeStation : q.getStationId();

        LambdaQueryWrapper<DisinfectRecord> w = new LambdaQueryWrapper<DisinfectRecord>()
                .eq(stationId != null, DisinfectRecord::getStationId, stationId)
                .eq(q.getBatchNo() != null, DisinfectRecord::getBatchNo, q.getBatchNo())
                .eq(q.getBagCode() != null, DisinfectRecord::getBagCode, q.getBagCode())
                .eq(q.getResult() != null, DisinfectRecord::getResult,
                        q.getResult() == null ? null : q.getResult().name())
                .eq(q.getMethod() != null, DisinfectRecord::getMethod,
                        q.getMethod() == null ? null : q.getMethod().name())
                .ge(q.getBeginTime() != null, DisinfectRecord::getDisinfectedAt, q.getBeginTime())
                .le(q.getEndTime() != null, DisinfectRecord::getDisinfectedAt, q.getEndTime())
                .orderByDesc(DisinfectRecord::getDisinfectedAt)
                .orderByDesc(DisinfectRecord::getId);

        Page<DisinfectRecord> page = disinfectMapper.selectPage(q.toPage(props.getPage().getMaxSize()), w);
        return PageResult.of(page, page.getRecords().stream().map(DisinfectRecordVO::of).toList());
    }
}
