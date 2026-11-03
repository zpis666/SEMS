package com.sems.module.maintenance.service;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import com.sems.common.PageResult;
import com.sems.config.SemsProperties;
import com.sems.module.bag.entity.Bag;
import com.sems.module.bag.mapper.BagMapper;
import com.sems.module.maintenance.dto.MaintenancePayloads;
import com.sems.module.maintenance.dto.MaintenanceQuery;
import com.sems.module.maintenance.entity.MaintenanceRecord;
import com.sems.module.maintenance.mapper.MaintenanceRecordMapper;
import com.sems.security.CurrentUser;
import com.sems.security.DataScopeChecker;
import com.sems.statemachine.BagEvent;
import com.sems.statemachine.BagStateMachine;
import com.sems.statemachine.Operator;
import org.springframework.stereotype.Service;

/** 维修、报废入口（T11、T12、T13）：只组装载荷并交给状态机，业务规则在 MaintenanceTransitionRules。 */
@Service
public class MaintenanceService {

    private final BagStateMachine stateMachine;
    private final MaintenanceRecordMapper recordMapper;
    private final BagMapper bagMapper;
    private final DataScopeChecker dataScope;
    private final SemsProperties props;

    public MaintenanceService(BagStateMachine stateMachine, MaintenanceRecordMapper recordMapper,
                              BagMapper bagMapper, DataScopeChecker dataScope, SemsProperties props) {
        this.stateMachine = stateMachine;
        this.recordMapper = recordMapper;
        this.bagMapper = bagMapper;
        this.dataScope = dataScope;
        this.props = props;
    }

    public void repair(String bagCode, String description) {
        requireBagOwnStation(bagCode);
        stateMachine.fire(bagCode, BagEvent.REPAIR, operator(), new MaintenancePayloads.Repair(description));
    }

    public void repairComplete(String bagCode, String remark) {
        requireBagOwnStation(bagCode);
        stateMachine.fire(bagCode, BagEvent.REPAIR_DONE, operator(), new MaintenancePayloads.RepairDone(remark));
    }

    public void scrap(String bagCode, String reason) {
        requireBagOwnStation(bagCode);
        stateMachine.fire(bagCode, BagEvent.SCRAP, operator(), new MaintenancePayloads.Scrap(reason));
    }

    /** 站管强制本站（忽略前端传值）。 */
    public PageResult<MaintenanceRecord> records(MaintenanceQuery query) {
        Page<MaintenanceRecord> page = query.toPage(props.getPage().getMaxSize());
        Long scope = dataScope.stationScopeOrNull();
        Page<MaintenanceRecord> result = recordMapper.selectPage(page, new LambdaQueryWrapper<MaintenanceRecord>()
                .eq(scope != null, MaintenanceRecord::getStationId, scope)
                .eq(query.getType() != null, MaintenanceRecord::getType, query.getType())
                .eq(query.getStatus() != null, MaintenanceRecord::getStatus, query.getStatus())
                .eq(query.getBagCode() != null, MaintenanceRecord::getBagCode, query.getBagCode())
                .ge(query.getBeginTime() != null, MaintenanceRecord::getCreatedAt, query.getBeginTime())
                .le(query.getEndTime() != null, MaintenanceRecord::getCreatedAt, query.getEndTime())
                .orderByDesc(MaintenanceRecord::getCreatedAt, MaintenanceRecord::getId));
        return PageResult.of(result, result.getRecords());
    }

    /**
     * 数据权限先于状态校验（D-SEC-02）：袋存在且不属本站直接 2002，不进入状态机（否则先返回 4001）。
     * 袋不存在时放行，由 fire 返回 3002；只读查询，写库仍只经状态机。
     */
    private void requireBagOwnStation(String bagCode) {
        Bag bag = bagMapper.selectOne(new LambdaQueryWrapper<Bag>().eq(Bag::getBagCode, bagCode));
        if (bag != null) {
            dataScope.requireOwnStation(bag.getStationId());
        }
    }

    private static Operator operator() {
        return Operator.of(CurrentUser.require());
    }
}
