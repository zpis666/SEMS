package com.sems.unit.statemachine;

import com.sems.common.BagCodeUtils;
import com.sems.common.BizException;
import com.sems.common.ErrorCode;
import com.sems.config.SemsProperties;
import com.sems.push.PushMessage;
import com.sems.push.PushService;
import com.sems.security.Role;
import com.sems.statemachine.BagEvent;
import com.sems.statemachine.BagInsert;
import com.sems.statemachine.BagSnapshot;
import com.sems.statemachine.BagStateMachine;
import com.sems.statemachine.BagStatus;
import com.sems.statemachine.BagTransferLog;
import com.sems.statemachine.BagTransferLogMapper;
import com.sems.statemachine.CreateBagPayload;
import com.sems.statemachine.IdempotentPayload;
import com.sems.statemachine.Operator;
import com.sems.statemachine.PatchResult;
import com.sems.statemachine.StateMachineMapper;
import com.sems.statemachine.TransitionPayload;
import com.sems.statemachine.TransitionRegistry;
import com.sems.statemachine.TransitionResult;
import com.sems.statemachine.TransitionRule;
import com.sems.statemachine.TransitionRuleProvider;
import com.sems.stock.StockAdjust;
import com.sems.stock.StockGate;
import org.assertj.core.api.ThrowableAssert.ThrowingCallable;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionSystemException;
import org.springframework.transaction.support.SimpleTransactionStatus;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

import java.time.Clock;
import java.time.Instant;
import java.time.ZoneId;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class BagStateMachineTest {

    private static final String CODE = BagCodeUtils.build("M", "2611", 1);
    private static final Operator USER = new Operator(7L, Role.USER, null);
    private static final Operator STATION_ADMIN = new Operator(8L, Role.STATION_ADMIN, 10L);
    private static final Operator PLATFORM_ADMIN = new Operator(1L, Role.PLATFORM_ADMIN, null);

    private final StateMachineMapper mapper = mock(StateMachineMapper.class);
    private final BagTransferLogMapper logMapper = mock(BagTransferLogMapper.class);
    private final StockGate stockGate = mock(StockGate.class);
    private final PushService pushService = mock(PushService.class);
    private final PlatformTransactionManager txManager = mock(PlatformTransactionManager.class);
    private final Clock clock = Clock.fixed(Instant.parse("2026-11-01T02:00:00Z"), ZoneId.of("Asia/Shanghai"));
    private SemsProperties props;

    @BeforeEach
    void setUp() throws Exception {
        SemsProperties.Borrow borrow = new SemsProperties.Borrow();
        borrow.setMaxHolding(3);
        props = new SemsProperties();
        props.setBorrow(borrow);
        when(txManager.getTransaction(any())).thenReturn(new SimpleTransactionStatus());
        TransactionSynchronizationManager.initSynchronization();
    }

    @AfterEach
    void tearDown() {
        TransactionSynchronizationManager.clear();
    }

    private BagStateMachine machine(TransitionRule... rules) {
        List<TransitionRuleProvider> providers = List.of(() -> List.of(rules));
        return new BagStateMachine(mapper, logMapper, new TransitionRegistry(providers), stockGate, pushService,
                txManager, clock, props);
    }

    private static BagSnapshot bag(BagStatus status) {
        return new BagSnapshot(1L, CODE, "M", 10L, status, 0, 50, 3, "BB20261101");
    }

    private static TransitionRule borrowRule() {
        return TransitionRule.of("T02").event(BagEvent.BORROW).from(BagStatus.IDLE).to(BagStatus.DELIVERING)
                .roles(Role.USER).build();
    }

    private static TransitionRule repairRule() {
        return TransitionRule.of("T11").event(BagEvent.REPAIR).from(BagStatus.IDLE).to(BagStatus.REPAIRING)
                .roles(Role.STATION_ADMIN).build();
    }

    private static void assertBiz(ThrowingCallable call, ErrorCode code) {
        assertThatThrownBy(call).isInstanceOfSatisfying(BizException.class,
                e -> assertThat(e.getErrorCode()).isEqualTo(code));
    }

    private static void runAfterCommit() {
        for (TransactionSynchronization s : TransactionSynchronizationManager.getSynchronizations()) {
            s.afterCommit();
        }
    }

    private void stubBorrowPath() {
        when(mapper.selectBagByCode(CODE)).thenReturn(bag(BagStatus.IDLE));
        when(mapper.lockUser(7L)).thenReturn(7L);
        when(mapper.countHolding(7L)).thenReturn(0);
        when(stockGate.tryDeduct(10L)).thenReturn(true);
    }

    @Test
    void missingBagThrows3002() {
        when(mapper.selectBagByCode(CODE)).thenReturn(null);
        BagStateMachine machine = machine(borrowRule());

        assertBiz(() -> machine.fire(CODE, BagEvent.BORROW, USER, null), ErrorCode.NOT_FOUND);
    }

    @Test
    void missingRuleThrows4001() {
        when(mapper.selectBagByCode(CODE)).thenReturn(bag(BagStatus.IDLE));
        BagStateMachine machine = machine(borrowRule());

        assertBiz(() -> machine.fire(CODE, BagEvent.SCRAP, PLATFORM_ADMIN, null), ErrorCode.ILLEGAL_TRANSITION);
        verify(mapper, never()).casUpdate(anyLong(), any(), anyInt(), any(), any(), anyInt());
    }

    @Test
    void wrongRoleThrows2001BeforeGuard() {
        when(mapper.selectBagByCode(CODE)).thenReturn(bag(BagStatus.IDLE));
        TransitionRule guarded = TransitionRule.of("T11").event(BagEvent.REPAIR).from(BagStatus.IDLE)
                .to(BagStatus.REPAIRING).roles(Role.STATION_ADMIN)
                .guard(ctx -> { throw new IllegalStateException("guard must not run"); })
                .build();
        BagStateMachine machine = machine(guarded);

        assertBiz(() -> machine.fire(CODE, BagEvent.REPAIR, USER, null), ErrorCode.FORBIDDEN_ROLE);
    }

    @Test
    void guardErrorCodeIsPropagated() {
        when(mapper.selectBagByCode(CODE)).thenReturn(bag(BagStatus.IDLE));
        TransitionRule guarded = TransitionRule.of("T11").event(BagEvent.REPAIR).from(BagStatus.IDLE)
                .to(BagStatus.REPAIRING).roles(Role.STATION_ADMIN)
                .guard(ctx -> { throw new BizException(ErrorCode.STATION_DISABLED); })
                .build();
        BagStateMachine machine = machine(guarded);

        assertBiz(() -> machine.fire(CODE, BagEvent.REPAIR, STATION_ADMIN, null), ErrorCode.STATION_DISABLED);
        verify(mapper, never()).casUpdate(anyLong(), any(), anyInt(), any(), any(), anyInt());
    }

    @Test
    void zeroRowUpdateThrows4002AndCompensatesOnce() {
        stubBorrowPath();
        when(mapper.casUpdate(anyLong(), any(), anyInt(), any(), any(), anyInt())).thenReturn(0);
        BagStateMachine machine = machine(borrowRule());

        assertBiz(() -> machine.fire(CODE, BagEvent.BORROW, USER, null), ErrorCode.CONCURRENT_CONFLICT);
        verify(stockGate, times(1)).compensate(10L);
    }

    @Test
    void stockDeductFailureDoesNotCompensate() {
        when(mapper.selectBagByCode(CODE)).thenReturn(bag(BagStatus.IDLE));
        when(stockGate.tryDeduct(10L)).thenThrow(new BizException(ErrorCode.STOCK_INSUFFICIENT));
        BagStateMachine machine = machine(borrowRule());

        assertBiz(() -> machine.fire(CODE, BagEvent.BORROW, USER, null), ErrorCode.STOCK_INSUFFICIENT);
        verify(mapper, never()).lockUser(anyLong());
        verify(stockGate, never()).compensate(anyLong());
    }

    @Test
    void redisUnavailableFailureDoesNotCompensate() {
        stubBorrowPath();
        when(stockGate.tryDeduct(10L)).thenReturn(false);
        when(mapper.casUpdate(anyLong(), any(), anyInt(), any(), any(), anyInt())).thenReturn(0);
        BagStateMachine machine = machine(borrowRule());

        assertBiz(() -> machine.fire(CODE, BagEvent.BORROW, USER, null), ErrorCode.CONCURRENT_CONFLICT);
        verify(stockGate, never()).compensate(anyLong());
    }

    @Test
    void holdingLimitBlocksAndCompensates() {
        stubBorrowPath();
        when(mapper.countHolding(7L)).thenReturn(3);
        BagStateMachine machine = machine(borrowRule());

        assertBiz(() -> machine.fire(CODE, BagEvent.BORROW, USER, null), ErrorCode.HOLDING_LIMIT);
        verify(mapper, never()).casUpdate(anyLong(), any(), anyInt(), any(), any(), anyInt());
        verify(stockGate, times(1)).compensate(10L);
    }

    @Test
    void borrowSucceedsWithoutCompensation() {
        stubBorrowPath();
        when(mapper.casUpdate(anyLong(), any(), anyInt(), any(), any(), anyInt())).thenReturn(1);
        BagStateMachine machine = machine(borrowRule());

        TransitionResult result = machine.fire(CODE, BagEvent.BORROW, USER, null);

        assertThat(result.to()).isEqualTo(BagStatus.DELIVERING);
        assertThat(result.ruleId()).isEqualTo("T02");
        verify(stockGate, never()).compensate(anyLong());
    }

    @Test
    void unknownCommitOutcomeWithExistingOrderDoesNotCompensate() {
        stubBorrowPath();
        when(mapper.casUpdate(anyLong(), any(), anyInt(), any(), any(), anyInt())).thenReturn(1);
        when(mapper.existsOrderByClientRequestIdAndBag("cr-1", 1L)).thenReturn(true);
        doThrow(new TransactionSystemException("commit lost")).when(txManager).commit(any());
        BagStateMachine machine = machine(borrowRule());

        assertThatThrownBy(() -> machine.fire(CODE, BagEvent.BORROW, USER, new BorrowPayload("cr-1")))
                .isInstanceOf(TransactionSystemException.class);
        verify(stockGate, never()).compensate(anyLong());
    }

    @Test
    void unknownCommitOutcomeWithoutClientRequestIdCompensatesWithoutLookup() {
        stubBorrowPath();
        when(mapper.casUpdate(anyLong(), any(), anyInt(), any(), any(), anyInt())).thenReturn(1);
        doThrow(new TransactionSystemException("commit lost")).when(txManager).commit(any());
        BagStateMachine machine = machine(borrowRule());

        assertThatThrownBy(() -> machine.fire(CODE, BagEvent.BORROW, USER, new BorrowPayload(null)))
                .isInstanceOf(TransactionSystemException.class);
        verify(mapper, never()).existsOrderByClientRequestIdAndBag(any(), anyLong());
        verify(stockGate, times(1)).compensate(10L);
    }

    @Test
    void unknownCommitOutcomeWithoutIdempotentPayloadCompensatesWithoutLookup() {
        stubBorrowPath();
        when(mapper.casUpdate(anyLong(), any(), anyInt(), any(), any(), anyInt())).thenReturn(1);
        doThrow(new TransactionSystemException("commit lost")).when(txManager).commit(any());
        BagStateMachine machine = machine(borrowRule());

        assertThatThrownBy(() -> machine.fire(CODE, BagEvent.BORROW, USER, null))
                .isInstanceOf(TransactionSystemException.class);
        verify(mapper, never()).existsOrderByClientRequestIdAndBag(any(), anyLong());
        verify(stockGate, times(1)).compensate(10L);
    }

    @Test
    void unknownCommitOutcomeWithoutOrderCompensatesOnce() {
        stubBorrowPath();
        when(mapper.casUpdate(anyLong(), any(), anyInt(), any(), any(), anyInt())).thenReturn(1);
        when(mapper.existsOrderByClientRequestIdAndBag("cr-1", 1L)).thenReturn(false);
        doThrow(new TransactionSystemException("commit lost")).when(txManager).commit(any());
        BagStateMachine machine = machine(borrowRule());

        assertThatThrownBy(() -> machine.fire(CODE, BagEvent.BORROW, USER, new BorrowPayload("cr-1")))
                .isInstanceOf(TransactionSystemException.class);
        verify(stockGate, times(1)).compensate(10L);
    }

    @Test
    void afterCommitFailuresDoNotAffectResultOrCompensate() {
        when(mapper.selectBagByCode(CODE)).thenReturn(bag(BagStatus.IDLE));
        when(mapper.casUpdate(anyLong(), any(), anyInt(), any(), any(), anyInt())).thenReturn(1);
        TransitionRule withSideEffects = TransitionRule.of("T11").event(BagEvent.REPAIR).from(BagStatus.IDLE)
                .to(BagStatus.REPAIRING).roles(Role.STATION_ADMIN)
                .action(ctx -> ctx.pushes().add(PushMessage.dashboardChanged()))
                .stock(ctx -> List.of(new StockAdjust(10L, -1)))
                .build();
        doThrow(new IllegalStateException("redis down")).when(stockGate).applyAdjusts(any());
        doThrow(new IllegalStateException("push down")).when(pushService).publish(any());
        BagStateMachine machine = machine(withSideEffects);

        TransitionResult result = machine.fire(CODE, BagEvent.REPAIR, STATION_ADMIN, null);
        runAfterCommit();

        assertThat(result.to()).isEqualTo(BagStatus.REPAIRING);
        verify(stockGate, never()).compensate(anyLong());
        verify(stockGate).applyAdjusts(List.of(new StockAdjust(10L, -1)));
        verify(pushService).publish(any());
    }

    @Test
    void transitionLogRecordsDirectionStationAndOperator() {
        when(mapper.selectBagByCode(CODE)).thenReturn(bag(BagStatus.IDLE));
        when(mapper.casUpdate(anyLong(), any(), anyInt(), any(), any(), anyInt())).thenReturn(1);
        BagStateMachine machine = machine(repairRule());

        machine.fire(CODE, BagEvent.REPAIR, STATION_ADMIN, null);

        ArgumentCaptor<BagTransferLog> captor = ArgumentCaptor.forClass(BagTransferLog.class);
        verify(logMapper).insert(captor.capture());
        BagTransferLog log = captor.getValue();
        assertThat(log.getBagId()).isEqualTo(1L);
        assertThat(log.getBagCode()).isEqualTo(CODE);
        assertThat(log.getFromStatus()).isEqualTo(BagStatus.IDLE);
        assertThat(log.getToStatus()).isEqualTo(BagStatus.REPAIRING);
        assertThat(log.getEvent()).isEqualTo(BagEvent.REPAIR);
        assertThat(log.getStockDirection().name()).isEqualTo("NONE");
        assertThat(log.getStationId()).isEqualTo(10L);
        assertThat(log.getOperatorId()).isEqualTo(8L);
        assertThat(log.getOperatorRole()).isEqualTo("STATION_ADMIN");
        assertThat(log.getRefType()).isEqualTo("NONE");
    }

    @Test
    void patchStationOverridesLogAndUpdateStation() {
        when(mapper.selectBagByCode(CODE)).thenReturn(bag(BagStatus.IDLE));
        when(mapper.casUpdate(anyLong(), any(), anyInt(), any(), any(), anyInt())).thenReturn(1);
        TransitionRule moved = TransitionRule.of("T11").event(BagEvent.REPAIR).from(BagStatus.IDLE)
                .to(BagStatus.REPAIRING).roles(Role.STATION_ADMIN)
                .patch(ctx -> PatchResult.of(20L, 1))
                .build();
        BagStateMachine machine = machine(moved);

        machine.fire(CODE, BagEvent.REPAIR, STATION_ADMIN, null);

        verify(mapper).casUpdate(1L, BagStatus.IDLE, 3, BagStatus.REPAIRING, 20L, 1);
        ArgumentCaptor<BagTransferLog> captor = ArgumentCaptor.forClass(BagTransferLog.class);
        verify(logMapper).insert(captor.capture());
        assertThat(captor.getValue().getStationId()).isEqualTo(20L);
    }

    @Test
    void createInsertsBagWithoutReadingAndLogsEmptyFromStatus() {
        TransitionRule create = TransitionRule.of("T00").event(BagEvent.CREATE).to(BagStatus.PENDING_IN)
                .roles(Role.PLATFORM_ADMIN).build();
        doAnswer(invocation -> {
            invocation.<BagInsert>getArgument(0).setId(99L);
            return 1;
        }).when(mapper).insertBag(any());
        BagStateMachine machine = machine(create);

        TransitionResult result = machine.fire(CODE, BagEvent.CREATE, PLATFORM_ADMIN,
                new CreateBagPayload("M", 10L, 50, "BB20261101"));

        verify(mapper, never()).selectBagByCode(any());
        ArgumentCaptor<BagInsert> insert = ArgumentCaptor.forClass(BagInsert.class);
        verify(mapper).insertBag(insert.capture());
        assertThat(insert.getValue().getBagCode()).isEqualTo(CODE);
        assertThat(insert.getValue().getSpec()).isEqualTo("M");
        assertThat(result.before()).isNull();
        assertThat(result.to()).isEqualTo(BagStatus.PENDING_IN);

        ArgumentCaptor<BagTransferLog> log = ArgumentCaptor.forClass(BagTransferLog.class);
        verify(logMapper).insert(log.capture());
        assertThat(log.getValue().getFromStatus()).isNull();
        assertThat(log.getValue().getToStatus()).isEqualTo(BagStatus.PENDING_IN);
        assertThat(log.getValue().getBagId()).isEqualTo(99L);
        assertThat(log.getValue().getStationId()).isEqualTo(10L);
    }

    @Test
    void payloadTypeMismatchIsProgrammingError() {
        when(mapper.selectBagByCode(CODE)).thenReturn(bag(BagStatus.IDLE));
        TransitionRule wrongPayload = TransitionRule.of("T11").event(BagEvent.REPAIR).from(BagStatus.IDLE)
                .to(BagStatus.REPAIRING).roles(Role.STATION_ADMIN)
                .guard(ctx -> ctx.payload(CreateBagPayload.class))
                .build();
        BagStateMachine machine = machine(wrongPayload);

        assertThatThrownBy(() -> machine.fire(CODE, BagEvent.REPAIR, STATION_ADMIN, new OtherPayload()))
                .isInstanceOf(IllegalStateException.class);
    }

    private record BorrowPayload(String clientRequestId) implements IdempotentPayload {
    }

    private record OtherPayload() implements TransitionPayload {
    }
}
