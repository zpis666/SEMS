package com.sems.unit.allocation;

import com.sems.common.BizException;
import com.sems.common.ErrorCode;
import com.sems.config.SemsProperties;
import com.sems.module.allocation.dto.AllocationPayload;
import com.sems.module.allocation.entity.AllocationDetail;
import com.sems.module.allocation.entity.AllocationOrder;
import com.sems.module.allocation.mapper.AllocationDetailMapper;
import com.sems.module.allocation.mapper.AllocationOrderMapper;
import com.sems.module.allocation.rule.AllocationCompleter;
import com.sems.module.allocation.rule.AllocationTransitionRules;
import com.sems.push.PushMessage;
import com.sems.security.DataScopeChecker;
import com.sems.security.Role;
import com.sems.stock.StockAdjust;
import com.sems.statemachine.BagSnapshot;
import com.sems.statemachine.BagStatus;
import com.sems.statemachine.Operator;
import com.sems.statemachine.PatchResult;
import com.sems.statemachine.TransitionContext;
import com.sems.statemachine.TransitionRule;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;

import java.time.LocalDateTime;
import java.util.Map;

import static java.util.function.Function.identity;
import static java.util.stream.Collectors.toMap;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/** T14、T15、T17 的守卫码顺序、Patch、Action 与库存（基线 4.3，SDS 5.3.5）。 */
class AllocationRulesTest {

    private static final LocalDateTime NOW = LocalDateTime.of(2026, 11, 1, 10, 0);
    private static final long SOURCE = 7L;
    private static final long TARGET = 8L;
    private static final Operator SOURCE_ADMIN = new Operator(10L, Role.STATION_ADMIN, SOURCE);
    private static final Operator TARGET_ADMIN = new Operator(11L, Role.STATION_ADMIN, TARGET);
    private static final Operator PLATFORM = new Operator(1L, Role.PLATFORM_ADMIN, null);

    private AllocationOrderMapper orderMapper;
    private AllocationDetailMapper detailMapper;
    private AllocationCompleter completer;
    private DataScopeChecker scope;
    private SemsProperties props;
    private Map<String, TransitionRule> rules;

    @BeforeEach
    void setUp() {
        orderMapper = mock(AllocationOrderMapper.class);
        detailMapper = mock(AllocationDetailMapper.class);
        completer = mock(AllocationCompleter.class);
        scope = mock(DataScopeChecker.class);
        props = new SemsProperties();
        SemsProperties.Allocation allocation = new SemsProperties.Allocation();
        allocation.setLostHours(72);
        props.setAllocation(allocation);
        rules = new AllocationTransitionRules(orderMapper, detailMapper, completer, scope, props).rules().stream()
                .collect(toMap(TransitionRule::getId, identity()));
    }

    private static AllocationOrder order(String status, boolean finished) {
        AllocationOrder o = new AllocationOrder();
        o.setId(1L);
        o.setAllocationNo("AL202611010001");
        o.setFromStationId(SOURCE);
        o.setToStationId(TARGET);
        o.setPlannedCount(2);
        o.setStatus(status);
        o.setDispatchFinished(finished);
        return o;
    }

    private static AllocationDetail detail(String status, LocalDateTime shippedAt) {
        AllocationDetail d = new AllocationDetail();
        d.setAllocationId(1L);
        d.setBagId(100L);
        d.setBagCode("SJB-S-2611-00001-0");
        d.setStatus(status);
        d.setShippedAt(shippedAt);
        return d;
    }

    private static BagSnapshot bag(BagStatus status, long stationId) {
        return new BagSnapshot(100L, "SJB-S-2611-00001-0", "S", stationId, status, 3, 50, 3, "BB1");
    }

    private static TransitionContext ctx(TransitionRule rule, BagSnapshot bag, Operator op) {
        return new TransitionContext(bag, rule.getEvent(), rule, op, new AllocationPayload(1L), NOW);
    }

    private static void assertCode(Runnable call, ErrorCode expected) {
        assertThatThrownBy(call::run)
                .isInstanceOfSatisfying(BizException.class,
                        e -> assertThat(e.getErrorCode()).isEqualTo(expected));
    }

    // ---- T14 调拨出库 ----

    @Test
    void transferOutRejectsMissingAllocation() {
        TransitionRule t14 = rules.get("T14");
        when(orderMapper.selectById(1L)).thenReturn(null);
        TransitionContext c = ctx(t14, bag(BagStatus.IDLE, SOURCE), SOURCE_ADMIN);

        assertCode(() -> t14.getGuard().check(c), ErrorCode.NOT_FOUND);
    }

    @Test
    void transferOutRejectsAfterDispatchFinished() {
        TransitionRule t14 = rules.get("T14");
        when(orderMapper.selectById(1L)).thenReturn(order("IN_TRANSIT", true));
        TransitionContext c = ctx(t14, bag(BagStatus.IDLE, SOURCE), SOURCE_ADMIN);

        assertCode(() -> t14.getGuard().check(c), ErrorCode.ALLOCATION_INVALID);
    }

    @Test
    void transferOutRejectsOperatorNotFromSourceStation() {
        TransitionRule t14 = rules.get("T14");
        when(orderMapper.selectById(1L)).thenReturn(order("CREATED", false));
        doThrow(new BizException(ErrorCode.FORBIDDEN_DATA)).when(scope).requireOwnStation(SOURCE);
        TransitionContext c = ctx(t14, bag(BagStatus.IDLE, SOURCE), TARGET_ADMIN);

        assertCode(() -> t14.getGuard().check(c), ErrorCode.FORBIDDEN_DATA);
    }

    @Test
    void transferOutRejectsBagNotInSourceStation() {
        TransitionRule t14 = rules.get("T14");
        when(orderMapper.selectById(1L)).thenReturn(order("CREATED", false));
        doThrow(new BizException(ErrorCode.FORBIDDEN_DATA)).when(scope).requireOwnStation(9L);
        TransitionContext c = ctx(t14, bag(BagStatus.IDLE, 9L), SOURCE_ADMIN);

        assertCode(() -> t14.getGuard().check(c), ErrorCode.FORBIDDEN_DATA);
    }

    @Test
    void transferOutRejectsBagAlreadyInSameAllocation() {
        TransitionRule t14 = rules.get("T14");
        when(orderMapper.selectById(1L)).thenReturn(order("IN_TRANSIT", false));
        when(detailMapper.selectOne(any())).thenReturn(detail("SHIPPED", NOW));
        TransitionContext c = ctx(t14, bag(BagStatus.IDLE, SOURCE), SOURCE_ADMIN);

        assertCode(() -> t14.getGuard().check(c), ErrorCode.ALLOCATION_INVALID);
    }

    @Test
    void transferOutActionFailsWhenPlannedCountReached() {
        TransitionRule t14 = rules.get("T14");
        when(orderMapper.selectById(1L)).thenReturn(order("IN_TRANSIT", false));
        when(orderMapper.incrementShipped(1L)).thenReturn(0);
        TransitionContext c = ctx(t14, bag(BagStatus.IDLE, SOURCE), SOURCE_ADMIN);
        t14.getGuard().check(c);

        assertCode(() -> t14.getAction().apply(c), ErrorCode.ALLOCATION_INVALID);
    }

    @Test
    void transferOutInsertsShippedDetailAndDecrementsSourceStock() {
        TransitionRule t14 = rules.get("T14");
        when(orderMapper.selectById(1L)).thenReturn(order("CREATED", false));
        when(orderMapper.incrementShipped(1L)).thenReturn(1);
        TransitionContext c = ctx(t14, bag(BagStatus.IDLE, SOURCE), SOURCE_ADMIN);
        t14.getGuard().check(c);

        t14.getAction().apply(c);

        ArgumentCaptor<AllocationDetail> captor = ArgumentCaptor.forClass(AllocationDetail.class);
        verify(detailMapper).insert(captor.capture());
        assertThat(captor.getValue().getStatus()).isEqualTo("SHIPPED");
        assertThat(captor.getValue().getShippedAt()).isEqualTo(NOW);
        assertThat(captor.getValue().getShippedBy()).isEqualTo(10L);
        assertThat(c.getRefType()).isEqualTo("ALLOCATION");
        assertThat(c.getRefNo()).isEqualTo("AL202611010001");
        assertThat(t14.getStock().compute(c)).containsExactly(new StockAdjust(SOURCE, -1));
        assertThat(c.pushes()).extracting(PushMessage::type)
                .containsExactly(PushMessage.STOCK_CHANGED, PushMessage.DASHBOARD_CHANGED);
    }

    // ---- T15 调拨入库 ----

    @Test
    void transferInRejectsBagNotShippedInThisAllocation() {
        TransitionRule t15 = rules.get("T15");
        when(orderMapper.selectById(1L)).thenReturn(order("IN_TRANSIT", true));
        when(detailMapper.selectOne(any())).thenReturn(null);
        TransitionContext c = ctx(t15, bag(BagStatus.TRANSFERRING, SOURCE), TARGET_ADMIN);

        assertCode(() -> t15.getGuard().check(c), ErrorCode.ALLOCATION_INVALID);
    }

    @Test
    void transferInRejectsOperatorNotTargetStation() {
        TransitionRule t15 = rules.get("T15");
        when(orderMapper.selectById(1L)).thenReturn(order("IN_TRANSIT", true));
        doThrow(new BizException(ErrorCode.FORBIDDEN_DATA)).when(scope).requireOwnStation(TARGET);
        TransitionContext c = ctx(t15, bag(BagStatus.TRANSFERRING, SOURCE), SOURCE_ADMIN);

        assertCode(() -> t15.getGuard().check(c), ErrorCode.FORBIDDEN_DATA);
    }

    @Test
    void transferInPatchesTargetStationAndIncrementsTargetStock() {
        TransitionRule t15 = rules.get("T15");
        when(orderMapper.selectById(1L)).thenReturn(order("IN_TRANSIT", true));
        when(detailMapper.selectOne(any())).thenReturn(detail("SHIPPED", NOW));
        TransitionContext c = ctx(t15, bag(BagStatus.TRANSFERRING, SOURCE), TARGET_ADMIN);
        t15.getGuard().check(c);

        assertThat(t15.getPatch().compute(c)).isEqualTo(PatchResult.of(TARGET, 0));
        when(detailMapper.markReceived(1L, 100L, 11L)).thenReturn(1);
        t15.getAction().apply(c);

        verify(orderMapper).incrementReceived(1L);
        verify(completer).tryComplete(1L);
        assertThat(t15.getStock().compute(c)).containsExactly(new StockAdjust(TARGET, 1));
        assertThat(c.pushes()).extracting(PushMessage::type)
                .containsExactly(PushMessage.STOCK_CHANGED, PushMessage.DASHBOARD_CHANGED);
    }

    @Test
    void transferInActionFailsWhenDetailNoLongerShipped() {
        TransitionRule t15 = rules.get("T15");
        when(orderMapper.selectById(1L)).thenReturn(order("IN_TRANSIT", true));
        when(detailMapper.selectOne(any())).thenReturn(detail("SHIPPED", NOW));
        when(detailMapper.markReceived(1L, 100L, 11L)).thenReturn(0);
        TransitionContext c = ctx(t15, bag(BagStatus.TRANSFERRING, SOURCE), TARGET_ADMIN);
        t15.getGuard().check(c);

        assertCode(() -> t15.getAction().apply(c), ErrorCode.ALLOCATION_INVALID);
    }

    // ---- T17 在途遗失 ----

    @Test
    void confirmLostRejectsBeforeTimeLimit() {
        TransitionRule t17 = rules.get("T17");
        when(orderMapper.selectById(1L)).thenReturn(order("IN_TRANSIT", true));
        when(detailMapper.selectOne(any())).thenReturn(detail("SHIPPED", NOW.minusHours(71)));
        TransitionContext c = ctx(t17, bag(BagStatus.TRANSFERRING, SOURCE), PLATFORM);

        assertCode(() -> t17.getGuard().check(c), ErrorCode.LOST_TIME_NOT_REACHED);
    }

    @Test
    void confirmLostRejectsWhenNotShipped() {
        TransitionRule t17 = rules.get("T17");
        when(orderMapper.selectById(1L)).thenReturn(order("IN_TRANSIT", true));
        when(detailMapper.selectOne(any())).thenReturn(detail("RECEIVED", NOW.minusHours(100)));
        TransitionContext c = ctx(t17, bag(BagStatus.TRANSFERRING, SOURCE), PLATFORM);

        assertCode(() -> t17.getGuard().check(c), ErrorCode.ALLOCATION_INVALID);
    }

    @Test
    void confirmLostAllowedAtTimeLimitMarksLostAndTriesComplete() {
        TransitionRule t17 = rules.get("T17");
        when(orderMapper.selectById(1L)).thenReturn(order("IN_TRANSIT", true));
        when(detailMapper.selectOne(any())).thenReturn(detail("SHIPPED", NOW.minusHours(72)));
        when(detailMapper.markLost(1L, 100L)).thenReturn(1);
        TransitionContext c = ctx(t17, bag(BagStatus.TRANSFERRING, SOURCE), PLATFORM);
        t17.getGuard().check(c);

        t17.getAction().apply(c);

        verify(completer).tryComplete(1L);
        assertThat(t17.getStock().compute(c)).isEmpty();
    }

    @Test
    void confirmLostActionFailsWhenDetailNoLongerShipped() {
        TransitionRule t17 = rules.get("T17");
        when(orderMapper.selectById(1L)).thenReturn(order("IN_TRANSIT", true));
        when(detailMapper.selectOne(any())).thenReturn(detail("SHIPPED", NOW.minusHours(80)));
        when(detailMapper.markLost(anyLong(), anyLong())).thenReturn(0);
        TransitionContext c = ctx(t17, bag(BagStatus.TRANSFERRING, SOURCE), PLATFORM);
        t17.getGuard().check(c);

        assertCode(() -> t17.getAction().apply(c), ErrorCode.ALLOCATION_INVALID);
    }
}
