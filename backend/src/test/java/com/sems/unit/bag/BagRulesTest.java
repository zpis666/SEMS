package com.sems.unit.bag;

import com.sems.common.BizException;
import com.sems.common.ErrorCode;
import com.sems.module.bag.rule.BagTransitionRules;
import com.sems.module.station.service.StationService;
import com.sems.push.PushMessage;
import com.sems.security.CurrentUser;
import com.sems.security.DataScopeChecker;
import com.sems.security.LoginUser;
import com.sems.security.Role;
import com.sems.statemachine.BagEvent;
import com.sems.statemachine.BagSnapshot;
import com.sems.statemachine.BagStatus;
import com.sems.statemachine.CreateBagPayload;
import com.sems.statemachine.Operator;
import com.sems.statemachine.TransitionContext;
import com.sems.statemachine.TransitionRule;
import com.sems.stock.StockAdjust;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;

/** T00、T01 规则逐条：角色、守卫码、库存调整、推送。 */
class BagRulesTest {

    private static final long OWN_STATION = 1L;
    private static final long OTHER_STATION = 2L;

    private StationService stationService;
    private Map<String, TransitionRule> rules;

    @BeforeEach
    void setUp() {
        stationService = mock(StationService.class);
        rules = new BagTransitionRules(stationService, new DataScopeChecker()).rules().stream()
                .collect(java.util.stream.Collectors.toMap(TransitionRule::getId, r -> r));
    }

    @AfterEach
    void tearDown() {
        CurrentUser.clear();
    }

    @Test
    void t00RequiresPlatformAdminAndEnabledStation() {
        TransitionRule t00 = rules.get("T00");
        assertThat(t00.getRoles()).containsExactly(Role.PLATFORM_ADMIN);
        assertThat(t00.getFrom()).isNull();
        assertThat(t00.getTo()).isEqualTo(BagStatus.PENDING_IN);

        CreateBagPayload payload = new CreateBagPayload("M", OWN_STATION, 50, "BB00000000000001");
        TransitionContext ctx = ctx(null, BagEvent.CREATE, t00, platform(), payload);
        t00.getGuard().check(ctx);
        verify(stationService).requireEnabled(OWN_STATION);

        doThrow(new BizException(ErrorCode.STATION_DISABLED)).when(stationService).requireEnabled(OTHER_STATION);
        TransitionContext disabled = ctx(null, BagEvent.CREATE, t00, platform(),
                new CreateBagPayload("M", OTHER_STATION, 50, "BB00000000000001"));
        assertThatThrownBy(() -> t00.getGuard().check(disabled))
                .isInstanceOfSatisfying(BizException.class,
                        e -> assertThat(e.getErrorCode()).isEqualTo(ErrorCode.STATION_DISABLED));
    }

    @Test
    void t00ActionPushesDashboardOnlyAndNoStockChange() {
        TransitionRule t00 = rules.get("T00");
        TransitionContext ctx = ctx(null, BagEvent.CREATE, t00, platform(),
                new CreateBagPayload("M", OWN_STATION, 50, "BB00000000000001"));
        t00.getAction().apply(ctx);
        assertThat(ctx.pushes()).extracting(PushMessage::type).containsExactly(PushMessage.DASHBOARD_CHANGED);
        assertThat(t00.getStock().compute(ctx)).isEmpty();
    }

    @Test
    void t01OnlyOwnStationAdminMayStockIn() {
        TransitionRule t01 = rules.get("T01");
        assertThat(t01.getRoles()).containsExactly(Role.STATION_ADMIN);
        assertThat(t01.getFrom()).isEqualTo(BagStatus.PENDING_IN);
        assertThat(t01.getTo()).isEqualTo(BagStatus.IDLE);

        TransitionContext other = ctx(pending(OTHER_STATION), BagEvent.STOCK_IN, t01, stationAdmin(OWN_STATION), null);
        assertThatThrownBy(() -> t01.getGuard().check(other))
                .isInstanceOfSatisfying(BizException.class,
                        e -> assertThat(e.getErrorCode()).isEqualTo(ErrorCode.FORBIDDEN_DATA));

        TransitionContext own = ctx(pending(OWN_STATION), BagEvent.STOCK_IN, t01, stationAdmin(OWN_STATION), null);
        t01.getGuard().check(own);
        t01.getAction().apply(own);
        assertThat(own.pushes()).extracting(PushMessage::type)
                .containsExactly(PushMessage.STOCK_CHANGED, PushMessage.DASHBOARD_CHANGED);
        assertThat(t01.getStock().compute(own)).containsExactly(new StockAdjust(OWN_STATION, 1));
    }

    @Test
    void t01RejectsNonStationAdminRole() {
        TransitionRule t01 = rules.get("T01");
        Operator platform = platform();
        assertThatThrownBy(() -> t01.requireRole(platform))
                .isInstanceOfSatisfying(BizException.class,
                        e -> assertThat(e.getErrorCode()).isEqualTo(ErrorCode.FORBIDDEN_ROLE));
    }

    private static BagSnapshot pending(long stationId) {
        return new BagSnapshot(10L, "SJB-M-2001-00001-0", "M", stationId, BagStatus.PENDING_IN, 0, 50, 0,
                "BB00000000000001");
    }

    private static TransitionContext ctx(BagSnapshot bag, BagEvent event, TransitionRule rule, Operator op,
                                         Object payload) {
        CurrentUser.set(loginUserOf(op));
        return new TransitionContext(bag, event, rule, op, (com.sems.statemachine.TransitionPayload) payload,
                LocalDateTime.of(2026, 11, 1, 10, 0));
    }

    private static LoginUser loginUserOf(Operator op) {
        return new LoginUser(op.userId(), op.role(), op.stationId(), "jti", 0);
    }

    private static Operator platform() {
        return new Operator(100L, Role.PLATFORM_ADMIN, null);
    }

    private static Operator stationAdmin(long stationId) {
        return new Operator(200L, Role.STATION_ADMIN, stationId);
    }
}
