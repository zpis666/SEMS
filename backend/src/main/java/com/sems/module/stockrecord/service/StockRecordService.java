package com.sems.module.stockrecord.service;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import com.sems.common.BizException;
import com.sems.common.ErrorCode;
import com.sems.common.PageResult;
import com.sems.config.SemsProperties;
import com.sems.module.stockrecord.dto.StockRecordQuery;
import com.sems.module.stockrecord.dto.StockRecordVO;
import com.sems.security.DataScopeChecker;
import com.sems.statemachine.BagTransferLog;
import com.sems.statemachine.BagTransferLogMapper;
import com.sems.statemachine.StockDirection;
import org.springframework.stereotype.Service;

/** 出入库流水查询（A51，SDS 5.3.2）：bag_transfer_log 中方向不为 NONE 的记录，只读。 */
@Service
public class StockRecordService {

    private final BagTransferLogMapper logMapper;
    private final DataScopeChecker scope;
    private final SemsProperties props;

    public StockRecordService(BagTransferLogMapper logMapper, DataScopeChecker scope, SemsProperties props) {
        this.logMapper = logMapper;
        this.scope = scope;
        this.props = props;
    }

    public PageResult<StockRecordVO> list(StockRecordQuery q) {
        if (q.getDirection() == StockDirection.NONE) {
            throw new BizException(ErrorCode.PARAM_INVALID, "方向只能是 IN 或 OUT");
        }
        Long scopeStation = scope.stationScopeOrNull();
        Long stationId = scopeStation != null ? scopeStation : q.getStationId();

        LambdaQueryWrapper<BagTransferLog> w = new LambdaQueryWrapper<BagTransferLog>()
                .ne(BagTransferLog::getStockDirection, StockDirection.NONE)
                .eq(q.getBagCode() != null, BagTransferLog::getBagCode, q.getBagCode())
                .eq(q.getDirection() != null, BagTransferLog::getStockDirection, q.getDirection())
                .eq(q.getEvent() != null, BagTransferLog::getEvent, q.getEvent())
                .eq(stationId != null, BagTransferLog::getStationId, stationId)
                .ge(q.getBeginTime() != null, BagTransferLog::getCreatedAt, q.getBeginTime())
                .le(q.getEndTime() != null, BagTransferLog::getCreatedAt, q.getEndTime())
                .orderByDesc(BagTransferLog::getCreatedAt)
                .orderByDesc(BagTransferLog::getId);

        Page<BagTransferLog> page = logMapper.selectPage(q.toPage(props.getPage().getMaxSize()), w);
        return PageResult.of(page, page.getRecords().stream().map(StockRecordVO::of).toList());
    }
}
