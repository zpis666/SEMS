package com.sems.unit.recycle;

import com.sems.common.BizException;
import com.sems.common.ErrorCode;
import com.sems.module.order.entity.BagOrder;
import com.sems.module.order.repo.OrderRepo;
import com.sems.module.recycle.rules.RecyclePayload;
import com.sems.module.recycle.rules.RecycleTransitionRules;
import com.sems.module.station.entity.Station;
import com.sems.module.station.mapper.StationMapper;
import com.sems.push.PushMessage;
import com.sems.security.Role;
import com.sems.statemachine.BagSnapshot;
import com.sems.statemachine.BagStatus;
import com.sems.statemachine.Operator;
import com.sems.statemachine.TransitionContext;
import com.sems.statemachine.TransitionRule;
import com.sems.stock.StockAdjust;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.time.LocalDateTime;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/** 回收侧规则（T06、T07、T08）：守卫失败码、跨站备注、未使用回收库存、找回备注仅追加一次。 */
class RecycleRulesTest {

    private static final String CODE = "SJB-M-2611-00001-0";
    private static final LocalDateTime NOW = LocalDateTime.of(2026, 11, 1, 10, 0);
    private static final Operator CONFIRM_STATION = new Operator(20L, Role.STATION_ADMIN, 10L);

    private OrderRepo repo;
    private StationMapper stations;
    private RecycleTransitionRules rules;

    @BeforeEach
    void setUp() {
        repo = mock(OrderRepo.class);
        stations = mock(StationMapper.class);
        when(repo.transit(any(), anyString(), any())).thenReturn(true);
        when(stations.selectById(10L)).thenReturn(station(10L, "东区站"));
        when(stations.selectById(11L)).thenReturn(station(11L, "西区站"));
        rules = new RecycleTransitionRules(repo, stations);
    }

    @Test
    void registersThreeRecycleRules() {
        assertThat(rules.rules()).extracting(TransitionRule::getId).containsExactly("T06", "T07", "T08");
    }

    @Test
    void t06GuardRejectsPendingUseWith4005() {
        when(repo.findHolding(1L)).thenReturn(java.util.Optional.of(order("PENDING_USE", null)));
        assertCode(() -> rule("T06").getGuard().check(ctx(bag(BagStatus.DELIVERING), rule("T06"), null)),
                ErrorCode.ORDER_STATUS_INVALID);
    }

    @Test
    void t06CrossStationRemarkAndTodoPushesForReturning() {
        BagOrder order = order("RETURNING", 11L);
        when(repo.findHolding(1L)).thenReturn(java.util.Optional.of(order));
        TransitionRule t06 = rule("T06");
        TransitionContext ctx = ctx(bag(BagStatus.DELIVERING), t06, new RecyclePayload("补充说明"));
        t06.getGuard().check(ctx);

        t06.getAction().apply(ctx);

        assertThat(ctx.getRemark()).isEqualTo("跨站投放：西区站→东区站；补充说明");
        assertThat(ctx.getRefType()).isEqualTo("ORDER");
        assertThat(ctx.pushes()).extracting(PushMessage::type).contains(PushMessage.TODO_CHANGED);
        assertThat(ctx.pushes().stream().filter(p -> PushMessage.TODO_CHANGED.equals(p.type())).count())
                .isEqualTo(2);
        verify(repo).transit(any(), eq("FINISHED"), any());
    }

    @Test
    void t06InUseSameStationHasNoCrossRemarkOrTodo() {
        BagOrder order = order("IN_USE", null);
        when(repo.findHolding(1L)).thenReturn(java.util.Optional.of(order));
        TransitionRule t06 = rule("T06");
        TransitionContext ctx = ctx(bag(BagStatus.DELIVERING), t06, new RecyclePayload(null));
        t06.getGuard().check(ctx);

        t06.getAction().apply(ctx);

        assertThat(ctx.getRemark()).isNull();
        assertThat(ctx.pushes()).extracting(PushMessage::type).doesNotContain(PushMessage.TODO_CHANGED);
        assertThat(t06.getPatch().compute(ctx).useCountDelta()).isEqualTo(1);
    }

    @Test
    void t07StocksConfirmStationAndDoesNotCountUse() {
        when(repo.findHolding(1L)).thenReturn(java.util.Optional.of(order("PENDING_USE", null)));
        TransitionRule t07 = rule("T07");
        TransitionContext ctx = ctx(bag(BagStatus.DELIVERING), t07, null);
        t07.getGuard().check(ctx);

        t07.getAction().apply(ctx);

        assertThat(t07.getStock().compute(ctx)).containsExactly(new StockAdjust(10L, 1));
        assertThat(t07.getPatch().compute(ctx).useCountDelta()).isZero();
        verify(repo).transit(any(), eq("CANCELLED"), any());
    }

    @Test
    void t08WithoutOrderOnlyLogsInTransitRemark() {
        when(repo.findLatestLostByBag(1L)).thenReturn(null);
        TransitionRule t08 = rule("T08");
        TransitionContext ctx = ctx(bag(BagStatus.LOST), t08, null);

        t08.getAction().apply(ctx);

        assertThat(ctx.getRemark()).isEqualTo("在途遗失找回");
        verify(repo, never()).transit(any(), anyString(), any());
    }

    @Test
    void t08AppendsFoundNoteOnlyOnce() {
        BagOrder lost = order("LOST", 7L);
        lost.setLostReason("未归还");
        when(repo.findLatestLostByBag(1L)).thenReturn(lost);
        TransitionRule t08 = rule("T08");

        t08.getAction().apply(ctx(bag(BagStatus.LOST), t08, null));
        verify(repo).transit(any(), eq("LOST"), any());

        // 已含"已找回"：不再追加，也不再写订单
        BagOrder found = order("LOST", 7L);
        found.setLostReason("未归还；已找回：2026-11-01 09:00:00 东区站");
        when(repo.findLatestLostByBag(1L)).thenReturn(found);
        t08.getAction().apply(ctx(bag(BagStatus.LOST), t08, null));
        verify(repo, org.mockito.Mockito.times(1)).transit(any(), eq("LOST"), any());
    }

    private TransitionRule rule(String id) {
        return rules.rules().stream().filter(r -> r.getId().equals(id)).findFirst().orElseThrow();
    }

    private TransitionContext ctx(BagSnapshot bag, TransitionRule rule, RecyclePayload payload) {
        return new TransitionContext(bag, rule.getEvent(), rule, CONFIRM_STATION, payload, NOW);
    }

    private static BagSnapshot bag(BagStatus status) {
        return new BagSnapshot(1L, CODE, "M", 10L, status, 0, 50, 3, "BB20261101");
    }

    private static BagOrder order(String status, Long userId) {
        BagOrder o = new BagOrder();
        o.setId(100L);
        o.setOrderNo("OD1");
        o.setOrderType("PICKUP");
        o.setUserId(userId == null ? 7L : userId);
        o.setBagId(1L);
        o.setBagCode(CODE);
        o.setStatus(status);
        o.setReturnStationId(status.equals("RETURNING") ? 11L : null);
        o.setBorrowedAt(NOW.minusDays(1));
        return o;
    }

    private static Station station(long id, String name) {
        Station s = new Station();
        s.setId(id);
        s.setName(name);
        s.setStatus("ENABLED");
        return s;
    }

    private static void assertCode(Runnable action, ErrorCode expected) {
        assertThatThrownBy(action::run)
                .isInstanceOf(BizException.class)
                .extracting(e -> ((BizException) e).getErrorCode())
                .isEqualTo(expected);
    }
}
