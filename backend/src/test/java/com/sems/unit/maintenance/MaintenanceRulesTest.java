package com.sems.unit.maintenance;

import com.sems.common.BizException;
import com.sems.common.ErrorCode;
import com.sems.module.maintenance.dto.MaintenancePayloads;
import com.sems.module.maintenance.entity.MaintenanceRecord;
import com.sems.module.maintenance.rule.MaintenanceTransitionRules;
import com.sems.module.maintenance.service.MaintenanceRecordWriter;
import com.sems.push.PushMessage;
import com.sems.security.CurrentUser;
import com.sems.security.DataScopeChecker;
import com.sems.security.LoginUser;
import com.sems.security.Role;
import com.sems.statemachine.BagEvent;
import com.sems.statemachine.BagSnapshot;
import com.sems.statemachine.BagStatus;
import com.sems.statemachine.Operator;
import com.sems.statemachine.TransitionContext;
import com.sems.statemachine.TransitionPayload;
import com.sems.statemachine.TransitionRule;
import com.sems.stock.StockAdjust;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.time.LocalDateTime;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/** T11、T12、T13 规则逐条：守卫码、action 写入、库存调整、推送。 */
class MaintenanceRulesTest {

    private static final long STATION = 1L;
    private static final long OTHER = 2L;
    private static final long ADMIN = 200L;

    private MaintenanceRecordWriter writer;
    private List<TransitionRule> rules;

    @BeforeEach
    void setUp() {
        writer = mock(MaintenanceRecordWriter.class);
        rules = new MaintenanceTransitionRules(new DataScopeChecker(), writer).rules();
    }

    @AfterEach
    void tearDown() {
        CurrentUser.clear();
    }

    @Test
    void registersRepairRepairDoneAndThreeScrapRules() {
        assertThat(rules).hasSize(5);
        assertThat(rules).extracting(TransitionRule::getId).containsOnly("T11", "T12", "T13");
        assertThat(rules).allSatisfy(r -> assertThat(r.getRoles()).containsExactly(Role.STATION_ADMIN));
        assertThat(rules).filteredOn(r -> r.getId().equals("T13")).extracting(TransitionRule::getFrom)
                .containsExactlyInAnyOrder(BagStatus.IDLE, BagStatus.RECYCLING, BagStatus.REPAIRING);
    }

    @Test
    void t11RequiresDescriptionAndOwnStation() {
        TransitionRule t11 = rule("T11", BagStatus.IDLE);
        loginAsAdmin(STATION);
        TransitionContext other = ctx(bag(OTHER, BagStatus.IDLE), BagEvent.REPAIR, t11,
                new MaintenancePayloads.Repair("破损"));
        assertThatThrownBy(() -> t11.getGuard().check(other)).satisfies(e ->
                assertThat(((BizException) e).getErrorCode()).isEqualTo(ErrorCode.FORBIDDEN_DATA));

        TransitionContext blank = ctx(bag(STATION, BagStatus.IDLE), BagEvent.REPAIR, t11,
                new MaintenancePayloads.Repair("  "));
        assertThatThrownBy(() -> t11.getGuard().check(blank)).satisfies(e ->
                assertThat(((BizException) e).getErrorCode()).isEqualTo(ErrorCode.PARAM_INVALID));
    }

    @Test
    void t11ActionOpensRecordAndDecrementsStock() {
        TransitionRule t11 = rule("T11", BagStatus.IDLE);
        loginAsAdmin(STATION);
        when(writer.openRepair(anyLong(), any(), anyLong(), any(), anyLong())).thenReturn(77L);
        TransitionContext ctx = ctx(bag(STATION, BagStatus.IDLE), BagEvent.REPAIR, t11,
                new MaintenancePayloads.Repair("外壳破损"));

        t11.getGuard().check(ctx);
        t11.getAction().apply(ctx);

        verify(writer).openRepair(10L, "SJB-M-2001-00001-0", STATION, "外壳破损", ADMIN);
        assertThat(ctx.getRefType()).isEqualTo("MAINTENANCE");
        assertThat(ctx.getRefNo()).isEqualTo("77");
        assertThat(ctx.pushes()).extracting(PushMessage::type)
                .containsExactly(PushMessage.STOCK_CHANGED, PushMessage.DASHBOARD_CHANGED);
        assertThat(t11.getStock().compute(ctx)).containsExactly(new StockAdjust(STATION, -1));
    }

    @Test
    void t12WithoutOpenRecordReturns4001() {
        TransitionRule t12 = rule("T12", BagStatus.REPAIRING);
        loginAsAdmin(STATION);
        when(writer.findOpenRepair(10L)).thenReturn(null);
        TransitionContext ctx = ctx(bag(STATION, BagStatus.REPAIRING), BagEvent.REPAIR_DONE, t12,
                new MaintenancePayloads.RepairDone(null));

        assertThatThrownBy(() -> t12.getGuard().check(ctx)).satisfies(e ->
                assertThat(((BizException) e).getErrorCode()).isEqualTo(ErrorCode.ILLEGAL_TRANSITION));
    }

    @Test
    void t12ClosesOpenRecordAsRepaired() {
        TransitionRule t12 = rule("T12", BagStatus.REPAIRING);
        loginAsAdmin(STATION);
        MaintenanceRecord open = new MaintenanceRecord();
        open.setId(55L);
        when(writer.findOpenRepair(10L)).thenReturn(open);
        TransitionContext ctx = ctx(bag(STATION, BagStatus.REPAIRING), BagEvent.REPAIR_DONE, t12,
                new MaintenancePayloads.RepairDone("已换件"));

        t12.getGuard().check(ctx);
        t12.getAction().apply(ctx);

        verify(writer).closeRepair(55L, MaintenanceRecordWriter.RESULT_REPAIRED, ADMIN);
        assertThat(ctx.getRemark()).isEqualTo("已换件");
        assertThat(ctx.pushes()).extracting(PushMessage::type).containsExactly(PushMessage.DASHBOARD_CHANGED);
        assertThat(t12.getStock().compute(ctx)).isEmpty();
    }

    @Test
    void t13FromIdleClosesOpenRecordWritesScrapAndDecrementsStock() {
        TransitionRule t13 = rule("T13", BagStatus.IDLE);
        loginAsAdmin(STATION);
        MaintenanceRecord open = new MaintenanceRecord();
        open.setId(55L);
        when(writer.findOpenRepair(10L)).thenReturn(open);
        when(writer.recordScrap(anyLong(), any(), anyLong(), any(), anyLong())).thenReturn(66L);
        TransitionContext ctx = ctx(bag(STATION, BagStatus.IDLE), BagEvent.SCRAP, t13,
                new MaintenancePayloads.Scrap("无法修复"));

        t13.getGuard().check(ctx);
        t13.getAction().apply(ctx);

        verify(writer).closeRepair(55L, MaintenanceRecordWriter.RESULT_SCRAPPED, ADMIN);
        verify(writer).recordScrap(10L, "SJB-M-2001-00001-0", STATION, "无法修复", ADMIN);
        assertThat(ctx.getRefNo()).isEqualTo("66");
        assertThat(ctx.pushes()).extracting(PushMessage::type)
                .containsExactly(PushMessage.STOCK_CHANGED, PushMessage.DASHBOARD_CHANGED);
        assertThat(t13.getStock().compute(ctx)).containsExactly(new StockAdjust(STATION, -1));
    }

    @Test
    void t13FromRepairingHasNoStockChangeAndNoStockPush() {
        TransitionRule t13 = rule("T13", BagStatus.REPAIRING);
        loginAsAdmin(STATION);
        when(writer.findOpenRepair(10L)).thenReturn(null);
        when(writer.recordScrap(anyLong(), any(), anyLong(), any(), anyLong())).thenReturn(67L);
        TransitionContext ctx = ctx(bag(STATION, BagStatus.REPAIRING), BagEvent.SCRAP, t13,
                new MaintenancePayloads.Scrap("报废"));

        t13.getGuard().check(ctx);
        t13.getAction().apply(ctx);

        verify(writer, never()).closeRepair(anyLong(), any(), anyLong());
        assertThat(ctx.pushes()).extracting(PushMessage::type).containsExactly(PushMessage.DASHBOARD_CHANGED);
        assertThat(t13.getStock().compute(ctx)).isEmpty();
    }

    @Test
    void t13RequiresReason() {
        TransitionRule t13 = rule("T13", BagStatus.RECYCLING);
        loginAsAdmin(STATION);
        TransitionContext ctx = ctx(bag(STATION, BagStatus.RECYCLING), BagEvent.SCRAP, t13,
                new MaintenancePayloads.Scrap(""));
        assertThatThrownBy(() -> t13.getGuard().check(ctx)).satisfies(e ->
                assertThat(((BizException) e).getErrorCode()).isEqualTo(ErrorCode.PARAM_INVALID));
        verify(writer, never()).recordScrap(anyLong(), any(), anyLong(), any(), anyLong());
    }

    private TransitionRule rule(String id, BagStatus from) {
        return rules.stream().filter(r -> r.getId().equals(id) && from.equals(r.getFrom())).findFirst().orElseThrow();
    }

    private static BagSnapshot bag(long stationId, BagStatus status) {
        return new BagSnapshot(10L, "SJB-M-2001-00001-0", "M", stationId, status, 0, 50, 0, "BB00000000000001");
    }

    private static TransitionContext ctx(BagSnapshot bag, BagEvent event, TransitionRule rule, TransitionPayload p) {
        return new TransitionContext(bag, event, rule, new Operator(ADMIN, Role.STATION_ADMIN, STATION), p,
                LocalDateTime.of(2026, 11, 1, 10, 0));
    }

    /** 当前站管登录于 stationId（守卫的数据权限以 CurrentUser 为准）。 */
    private static void loginAsAdmin(long stationId) {
        CurrentUser.set(new LoginUser(ADMIN, Role.STATION_ADMIN, stationId, "jti", 0));
    }
}
