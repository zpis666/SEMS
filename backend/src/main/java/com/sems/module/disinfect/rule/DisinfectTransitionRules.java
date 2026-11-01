package com.sems.module.disinfect.rule;

import com.sems.common.BizException;
import com.sems.common.ErrorCode;
import com.sems.module.disinfect.dto.DisinfectPayload;
import com.sems.module.disinfect.dto.DisinfectResult;
import com.sems.module.disinfect.entity.DisinfectRecord;
import com.sems.module.disinfect.mapper.DisinfectRecordMapper;
import com.sems.module.maintenance.entity.MaintenanceRecord;
import com.sems.module.maintenance.mapper.MaintenanceRecordMapper;
import com.sems.push.PushMessage;
import com.sems.security.DataScopeChecker;
import com.sems.security.Role;
import com.sems.stock.StockAdjust;
import com.sems.statemachine.BagEvent;
import com.sems.statemachine.BagStatus;
import com.sems.statemachine.TransitionContext;
import com.sems.statemachine.TransitionRule;
import com.sems.statemachine.TransitionRuleProvider;
import org.springframework.stereotype.Component;

import java.util.List;

/** 消毒相关转移：T09 合格回到空闲，T10 不合格转维修（基线 4.3）。 */
@Component
public class DisinfectTransitionRules implements TransitionRuleProvider {

    private static final String REF_DISINFECT = "DISINFECT";

    private final DataScopeChecker scope;
    private final DisinfectRecordMapper disinfectMapper;
    private final MaintenanceRecordMapper maintenanceMapper;

    public DisinfectTransitionRules(DataScopeChecker scope, DisinfectRecordMapper disinfectMapper,
                                    MaintenanceRecordMapper maintenanceMapper) {
        this.scope = scope;
        this.disinfectMapper = disinfectMapper;
        this.maintenanceMapper = maintenanceMapper;
    }

    @Override
    public List<TransitionRule> rules() {
        return List.of(passRule(), failRule());
    }

    /** T09 消毒合格：RECYCLING → IDLE，本站库存 +1。 */
    private TransitionRule passRule() {
        return TransitionRule.of("T09")
                .event(BagEvent.DISINFECT_PASS).from(BagStatus.RECYCLING).to(BagStatus.IDLE)
                .roles(Role.STATION_ADMIN)
                .guard(ctx -> {
                    scope.requireOwnStation(ctx.bag().stationId());
                    // 基线 4.3 T09：达到上限须报废（T13），不能再回到空闲
                    if (ctx.bag().useCount() >= ctx.bag().maxUseCount()) {
                        throw new BizException(ErrorCode.MAX_USE_REACHED);
                    }
                })
                .action(ctx -> {
                    DisinfectPayload p = ctx.payload(DisinfectPayload.class);
                    insertRecord(ctx, p, DisinfectResult.PASS);
                    ctx.setRefType(REF_DISINFECT);
                    ctx.setRefNo(p.batchNo());
                    ctx.pushes().add(PushMessage.stockChanged(ctx.bag().stationId()));
                    ctx.pushes().add(PushMessage.dashboardChanged());
                })
                .stock(ctx -> List.of(new StockAdjust(ctx.bag().stationId(), 1)))
                .build();
    }

    /** T10 消毒不合格：RECYCLING → REPAIRING，同事务写维修记录（OPEN）。 */
    private TransitionRule failRule() {
        return TransitionRule.of("T10")
                .event(BagEvent.DISINFECT_FAIL).from(BagStatus.RECYCLING).to(BagStatus.REPAIRING)
                .roles(Role.STATION_ADMIN)
                .guard(ctx -> {
                    scope.requireOwnStation(ctx.bag().stationId());
                    DisinfectPayload p = ctx.payload(DisinfectPayload.class);
                    if (p.defectDesc() == null || p.defectDesc().isBlank()) {
                        throw new BizException(ErrorCode.PARAM_INVALID, "不合格须填写缺陷说明");
                    }
                })
                .action(ctx -> {
                    DisinfectPayload p = ctx.payload(DisinfectPayload.class);
                    insertRecord(ctx, p, DisinfectResult.FAIL);
                    insertOpenRepair(ctx, p);
                    ctx.setRefType(REF_DISINFECT);
                    ctx.setRefNo(p.batchNo());
                    ctx.pushes().add(PushMessage.dashboardChanged());
                })
                .build();
    }

    private void insertRecord(TransitionContext ctx, DisinfectPayload p, DisinfectResult result) {
        DisinfectRecord record = new DisinfectRecord();
        record.setBatchNo(p.batchNo());
        record.setStationId(ctx.bag().stationId());
        record.setBagId(ctx.bag().id());
        record.setBagCode(ctx.bag().bagCode());
        record.setMethod(p.method().name());
        record.setResult(result.name());
        record.setDefectDesc(result == DisinfectResult.FAIL ? p.defectDesc() : null);
        record.setOperatorId(ctx.operator().userId());
        record.setDisinfectedAt(ctx.now());
        disinfectMapper.insert(record);
    }

    private void insertOpenRepair(TransitionContext ctx, DisinfectPayload p) {
        MaintenanceRecord repair = new MaintenanceRecord();
        repair.setBagId(ctx.bag().id());
        repair.setBagCode(ctx.bag().bagCode());
        repair.setStationId(ctx.bag().stationId());
        repair.setType("REPAIR");
        repair.setDescription(p.defectDesc());
        repair.setStatus("OPEN");
        repair.setReporterId(ctx.operator().userId());
        maintenanceMapper.insert(repair);
    }
}
