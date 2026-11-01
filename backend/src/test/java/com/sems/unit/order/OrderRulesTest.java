package com.sems.unit.order;

import com.sems.common.BizException;
import com.sems.common.ErrorCode;
import com.sems.config.SemsProperties;
import com.sems.module.order.entity.BagOrder;
import com.sems.module.order.repo.OrderRepo;
import com.sems.module.order.rules.OrderPayloads.BorrowPayload;
import com.sems.module.order.rules.OrderPayloads.LostPayload;
import com.sems.module.order.rules.OrderPayloads.OrderRefPayload;
import com.sems.module.order.rules.OrderPayloads.ReturnPayload;
import com.sems.module.order.rules.OrderPayloads.StartUsePayload;
import com.sems.module.order.rules.OrderTransitionRules;
import com.sems.module.station.entity.Station;
import com.sems.module.station.mapper.StationMapper;
import com.sems.push.PushMessage;
import com.sems.security.Role;
import com.sems.statemachine.BagSnapshot;
import com.sems.statemachine.BagStatus;
import com.sems.statemachine.Operator;
import com.sems.statemachine.TransitionContext;
import com.sems.statemachine.TransitionPayload;
import com.sems.statemachine.TransitionRule;
import com.sems.stock.StockAdjust;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.dao.DuplicateKeyException;

import java.time.LocalDateTime;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/** 订单侧规则（T02、T03、T04、T05、T16）逐条覆盖守卫失败码与动作写入。 */
class OrderRulesTest {

    private static final String CODE = "SJB-M-2611-00001-0";
    private static final LocalDateTime NOW = LocalDateTime.of(2026, 11, 1, 10, 0);
    private static final Operator USER = new Operator(7L, Role.USER, null);
    private static final Operator OTHER_USER = new Operator(8L, Role.USER, null);
    private static final Operator PLATFORM = new Operator(1L, Role.PLATFORM_ADMIN, null);

    private OrderRepo repo;
    private StationMapper stations;
    private OrderTransitionRules rules;

    @BeforeEach
    void setUp() {
        repo = mock(OrderRepo.class);
        stations = mock(StationMapper.class);
        when(repo.transit(any(), anyString(), any())).thenReturn(true);
        SemsProperties props = new SemsProperties();
        SemsProperties.Order order = new SemsProperties.Order();
        order.setLostDays(14);
        order.setOverdueDays(7);
        props.setOrder(order);
        rules = new OrderTransitionRules(repo, stations, props);
    }

    @Test
    void registersFiveOrderRules() {
        assertThat(rules.rules()).extracting(TransitionRule::getId)
                .containsExactly("T02", "T03", "T04", "T05", "T16");
    }

    @Test
    void t02GuardRejectsDisabledStationWith4009() {
        when(stations.selectById(10L)).thenReturn(station(10L, "DISABLED"));
        assertCode(() -> rule("T02").getGuard().check(ctx(bag(BagStatus.IDLE, 10L), rule("T02"), USER,
                new BorrowPayload("PICKUP", "c"))), ErrorCode.STATION_DISABLED);
    }

    @Test
    void t02ActionInsertsPendingUseOrderAndPushes() {
        when(stations.selectById(10L)).thenReturn(station(10L, "ENABLED"));
        TransitionRule t02 = rule("T02");
        TransitionContext ctx = ctx(bag(BagStatus.IDLE, 10L), t02, USER, new BorrowPayload("SEND", "uuid-1"));

        t02.getAction().apply(ctx);

        ArgumentCaptor<BagOrder> captor = ArgumentCaptor.forClass(BagOrder.class);
        verify(repo).insert(captor.capture());
        BagOrder inserted = captor.getValue();
        assertThat(inserted.getStatus()).isEqualTo("PENDING_USE");
        assertThat(inserted.getOrderNo()).startsWith("OD");
        assertThat(inserted.getClientRequestId()).isEqualTo("uuid-1");
        assertThat(inserted.getUserId()).isEqualTo(7L);
        assertThat(inserted.getBorrowStationId()).isEqualTo(10L);
        assertThat(ctx.getRefType()).isEqualTo("ORDER");
        assertThat(ctx.attr("orderNo", String.class)).isEqualTo(inserted.getOrderNo());
        assertThat(ctx.pushes()).extracting(PushMessage::type)
                .containsExactly(PushMessage.ORDER_CHANGED, PushMessage.DASHBOARD_CHANGED, PushMessage.STOCK_CHANGED);
    }

    @Test
    void t03GuardRejectsOtherUserWith2002() {
        when(repo.findHolding(1L)).thenReturn(Optional.of(order("PENDING_USE", 7L)));
        assertCode(() -> rule("T03").getGuard().check(ctx(bag(BagStatus.DELIVERING, 10L), rule("T03"), OTHER_USER,
                new OrderRefPayload("OD1"))), ErrorCode.FORBIDDEN_DATA);
    }

    @Test
    void t03GuardRejectsNonPendingWith4005() {
        when(repo.findHolding(1L)).thenReturn(Optional.of(order("IN_USE", 7L)));
        assertCode(() -> rule("T03").getGuard().check(ctx(bag(BagStatus.DELIVERING, 10L), rule("T03"), USER,
                new OrderRefPayload("OD1"))), ErrorCode.ORDER_STATUS_INVALID);
    }

    @Test
    void t03ActionCancelsAndRestoresStockAtOriginStation() {
        when(repo.findHolding(1L)).thenReturn(Optional.of(order("PENDING_USE", 7L)));
        TransitionRule t03 = rule("T03");
        TransitionContext ctx = ctx(bag(BagStatus.DELIVERING, 10L), t03, USER, new OrderRefPayload("OD1"));
        t03.getGuard().check(ctx);

        t03.getAction().apply(ctx);

        verify(repo).transit(any(), org.mockito.ArgumentMatchers.eq("CANCELLED"), any());
        assertThat(t03.getStock().compute(ctx)).containsExactly(new StockAdjust(10L, 1));
        assertThat(ctx.getRefNo()).isEqualTo("OD1");
    }

    @Test
    void t04GuardRejectsBadTrackingNoWith3001() {
        when(repo.findHolding(1L)).thenReturn(Optional.of(sendOrder("PENDING_USE")));
        StartUsePayload p = new StartUsePayload("OD1", null, null, "SF", "abc", "张三", "13800001234");
        assertCode(() -> rule("T04").getGuard().check(ctx(bag(BagStatus.DELIVERING, 10L), rule("T04"), USER, p)),
                ErrorCode.PARAM_INVALID);
    }

    @Test
    void t04GuardRejectsPickupWithoutParcelCountWith3001() {
        when(repo.findHolding(1L)).thenReturn(Optional.of(order("PENDING_USE", 7L)));
        StartUsePayload p = new StartUsePayload("OD1", "A1,B2", null, null, null, null, null);
        assertCode(() -> rule("T04").getGuard().check(ctx(bag(BagStatus.DELIVERING, 10L), rule("T04"), USER, p)),
                ErrorCode.PARAM_INVALID);
    }

    @Test
    void t04ActionRejectsDuplicateTrackingWith4007() {
        when(repo.findHolding(1L)).thenReturn(Optional.of(sendOrder("PENDING_USE")));
        when(repo.trackingExists("SF", "SF1234567890")).thenReturn(true);
        TransitionRule t04 = rule("T04");
        TransitionContext ctx = ctx(bag(BagStatus.DELIVERING, 10L), t04, USER, sendPayload("SF1234567890"));
        t04.getGuard().check(ctx);
        assertCode(() -> t04.getAction().apply(ctx), ErrorCode.TRACKING_NO_DUPLICATE);
    }

    @Test
    void t04ActionMapsUniqueKeyRaceTo4007() {
        when(repo.findHolding(1L)).thenReturn(Optional.of(sendOrder("PENDING_USE")));
        when(repo.transit(any(), anyString(), any())).thenThrow(new DuplicateKeyException("uk"));
        TransitionRule t04 = rule("T04");
        TransitionContext ctx = ctx(bag(BagStatus.DELIVERING, 10L), t04, USER, sendPayload("SF1234567890"));
        t04.getGuard().check(ctx);
        assertCode(() -> t04.getAction().apply(ctx), ErrorCode.TRACKING_NO_DUPLICATE);
    }

    @Test
    void t05GuardRejectsNonInUseWith4005() {
        when(repo.findHolding(1L)).thenReturn(Optional.of(order("PENDING_USE", 7L)));
        assertCode(() -> rule("T05").getGuard().check(ctx(bag(BagStatus.DELIVERING, 10L), rule("T05"), USER,
                new ReturnPayload("OD1", 11L))), ErrorCode.ORDER_STATUS_INVALID);
    }

    @Test
    void t05GuardRejectsDisabledReturnStationWith4009() {
        when(repo.findHolding(1L)).thenReturn(Optional.of(order("IN_USE", 7L)));
        when(stations.selectById(11L)).thenReturn(station(11L, "DISABLED"));
        assertCode(() -> rule("T05").getGuard().check(ctx(bag(BagStatus.DELIVERING, 10L), rule("T05"), USER,
                new ReturnPayload("OD1", 11L))), ErrorCode.STATION_DISABLED);
    }

    @Test
    void t16GuardRejectsBeforeLostDaysWith4010() {
        BagOrder order = order("IN_USE", 7L);
        order.setBorrowedAt(NOW.minusDays(13));
        when(repo.findHolding(1L)).thenReturn(Optional.of(order));
        assertCode(() -> rule("T16").getGuard().check(ctx(bag(BagStatus.DELIVERING, 10L), rule("T16"), PLATFORM,
                new LostPayload("OD1", "未归还"))), ErrorCode.LOST_TIME_NOT_REACHED);
    }

    @Test
    void t16GuardRejectsBlankReasonWith3001() {
        assertCode(() -> rule("T16").getGuard().check(ctx(bag(BagStatus.DELIVERING, 10L), rule("T16"), PLATFORM,
                new LostPayload("OD1", " "))), ErrorCode.PARAM_INVALID);
    }

    @Test
    void t16ActionMarksLostAndPushesOrder() {
        BagOrder order = order("IN_USE", 7L);
        order.setBorrowedAt(NOW.minusDays(20));
        when(repo.findHolding(1L)).thenReturn(Optional.of(order));
        TransitionRule t16 = rule("T16");
        TransitionContext ctx = ctx(bag(BagStatus.DELIVERING, 10L), t16, PLATFORM, new LostPayload("OD1", "未归还"));
        t16.getGuard().check(ctx);

        t16.getAction().apply(ctx);

        verify(repo).transit(any(), org.mockito.ArgumentMatchers.eq("LOST"), any());
        assertThat(ctx.pushes()).extracting(PushMessage::type).contains(PushMessage.ORDER_CHANGED);
    }

    private TransitionRule rule(String id) {
        return rules.rules().stream().filter(r -> r.getId().equals(id)).findFirst().orElseThrow();
    }

    private static TransitionContext ctx(BagSnapshot bag, TransitionRule rule, Operator op, TransitionPayload payload) {
        return new TransitionContext(bag, rule.getEvent(), rule, op, payload, NOW);
    }

    private static BagSnapshot bag(BagStatus status, Long stationId) {
        return new BagSnapshot(1L, CODE, "M", stationId, status, 0, 50, 3, "BB20261101");
    }

    private static BagOrder order(String status, Long userId) {
        BagOrder o = new BagOrder();
        o.setId(100L);
        o.setOrderNo("OD1");
        o.setOrderType("PICKUP");
        o.setUserId(userId);
        o.setBagId(1L);
        o.setBagCode(CODE);
        o.setStatus(status);
        o.setBorrowedAt(NOW.minusDays(1));
        return o;
    }

    private static BagOrder sendOrder(String status) {
        BagOrder o = order(status, 7L);
        o.setOrderType("SEND");
        return o;
    }

    private static StartUsePayload sendPayload(String trackingNo) {
        return new StartUsePayload("OD1", null, null, "SF", trackingNo, "张三", "13800001234");
    }

    private static Station station(long id, String status) {
        Station s = new Station();
        s.setId(id);
        s.setName("站" + id);
        s.setStatus(status);
        return s;
    }

    private static void assertCode(Runnable action, ErrorCode expected) {
        assertThatThrownBy(action::run)
                .isInstanceOf(BizException.class)
                .extracting(e -> ((BizException) e).getErrorCode())
                .isEqualTo(expected);
    }

}
