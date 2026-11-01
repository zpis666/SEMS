package com.sems.module.maintenance.rule;

import com.sems.common.BizException;
import com.sems.common.ErrorCode;
import com.sems.module.maintenance.dto.MaintenancePayloads;
import com.sems.module.maintenance.entity.MaintenanceRecord;
import com.sems.module.maintenance.service.MaintenanceRecordWriter;
import com.sems.push.PushMessage;
import com.sems.security.DataScopeChecker;
import com.sems.security.Role;
import com.sems.statemachine.BagEvent;
import com.sems.statemachine.BagStatus;
import com.sems.statemachine.TransitionRule;
import com.sems.statemachine.TransitionRuleProvider;
import com.sems.stock.StockAdjust;
import org.springframework.stereotype.Component;

import java.util.List;

/** 维修与报废规则：T11、T12、T13（T13 对三个前态各一条，SDS 5.4.6）。 */
@Component
public class MaintenanceTransitionRules implements TransitionRuleProvider {

    static final String REF_MAINTENANCE = "MAINTENANCE";
    static final String OPEN_RECORD_ATTR = "openRepair";

    private final DataScopeChecker dataScope;
    private final MaintenanceRecordWriter writer;

    public MaintenanceTransitionRules(DataScopeChecker dataScope, MaintenanceRecordWriter writer) {
        this.dataScope = dataScope;
        this.writer = writer;
    }

    @Override
    public List<TransitionRule> rules() {
        return List.of(repair(), repairDone(), scrap(BagStatus.IDLE), scrap(BagStatus.RECYCLING),
                scrap(BagStatus.REPAIRING));
    }

    /** T11 报修：IDLE → REPAIRING，写 OPEN 维修记录，本站库存 −1。 */
    private TransitionRule repair() {
        return TransitionRule.of("T11").event(BagEvent.REPAIR).from(BagStatus.IDLE).to(BagStatus.REPAIRING)
                .roles(Role.STATION_ADMIN)
                .guard(ctx -> {
                    dataScope.requireOwnStation(ctx.bag().stationId());
                    requireText(ctx.payload(MaintenancePayloads.Repair.class), "破损描述必填",
                            MaintenancePayloads.Repair::description);
                })
                .action(ctx -> {
                    Long recordId = writer.openRepair(ctx.bag().id(), ctx.bag().bagCode(), ctx.bag().stationId(),
                            ctx.payload(MaintenancePayloads.Repair.class).description(), ctx.operator().userId());
                    ctx.setRefType(REF_MAINTENANCE);
                    ctx.setRefNo(String.valueOf(recordId));
                    ctx.pushes().add(PushMessage.stockChanged(ctx.bag().stationId()));
                    ctx.pushes().add(PushMessage.dashboardChanged());
                })
                .stock(ctx -> List.of(new StockAdjust(ctx.bag().stationId(), -1)))
                .build();
    }

    /** T12 修复完成：REPAIRING → RECYCLING，须存在 OPEN 维修记录（4001），记录关闭为 REPAIRED。 */
    private TransitionRule repairDone() {
        return TransitionRule.of("T12").event(BagEvent.REPAIR_DONE).from(BagStatus.REPAIRING).to(BagStatus.RECYCLING)
                .roles(Role.STATION_ADMIN)
                .guard(ctx -> {
                    dataScope.requireOwnStation(ctx.bag().stationId());
                    MaintenanceRecord open = writer.findOpenRepair(ctx.bag().id());
                    if (open == null) {
                        throw new BizException(ErrorCode.ILLEGAL_TRANSITION, "不存在未结的维修记录");
                    }
                    ctx.putAttr(OPEN_RECORD_ATTR, open);
                })
                .action(ctx -> {
                    MaintenanceRecord open = ctx.attr(OPEN_RECORD_ATTR, MaintenanceRecord.class);
                    writer.closeRepair(open.getId(), MaintenanceRecordWriter.RESULT_REPAIRED, ctx.operator().userId());
                    ctx.setRefType(REF_MAINTENANCE);
                    ctx.setRefNo(String.valueOf(open.getId()));
                    ctx.setRemark(payloadRemark(ctx));
                    ctx.pushes().add(PushMessage.dashboardChanged());
                })
                .build();
    }

    /** T13 报废：IDLE / RECYCLING / REPAIRING → SCRAPPED。前态 IDLE 时本站库存 −1。 */
    private TransitionRule scrap(BagStatus from) {
        return TransitionRule.of("T13").event(BagEvent.SCRAP).from(from).to(BagStatus.SCRAPPED)
                .roles(Role.STATION_ADMIN)
                .guard(ctx -> {
                    dataScope.requireOwnStation(ctx.bag().stationId());
                    requireText(ctx.payload(MaintenancePayloads.Scrap.class), "报废原因必填",
                            MaintenancePayloads.Scrap::reason);
                })
                .action(ctx -> {
                    MaintenanceRecord open = writer.findOpenRepair(ctx.bag().id());
                    if (open != null) {
                        writer.closeRepair(open.getId(), MaintenanceRecordWriter.RESULT_SCRAPPED,
                                ctx.operator().userId());
                    }
                    Long scrapId = writer.recordScrap(ctx.bag().id(), ctx.bag().bagCode(), ctx.bag().stationId(),
                            ctx.payload(MaintenancePayloads.Scrap.class).reason(), ctx.operator().userId());
                    ctx.setRefType(REF_MAINTENANCE);
                    ctx.setRefNo(String.valueOf(scrapId));
                    if (ctx.bag().status() == BagStatus.IDLE) {
                        ctx.pushes().add(PushMessage.stockChanged(ctx.bag().stationId()));
                    }
                    ctx.pushes().add(PushMessage.dashboardChanged());
                })
                .stock(ctx -> ctx.bag().status() == BagStatus.IDLE
                        ? List.of(new StockAdjust(ctx.bag().stationId(), -1))
                        : List.of())
                .build();
    }

    private static String payloadRemark(com.sems.statemachine.TransitionContext ctx) {
        MaintenancePayloads.RepairDone payload = ctx.payload(MaintenancePayloads.RepairDone.class);
        return payload == null ? null : payload.remark();
    }

    /** 必填文本（DTO 已校验，此处防御性兜底）。 */
    private static <P> void requireText(P payload, String message,
                                        java.util.function.Function<P, String> field) {
        String value = payload == null ? null : field.apply(payload);
        if (value == null || value.isBlank()) {
            throw new BizException(ErrorCode.PARAM_INVALID, message);
        }
    }
}
