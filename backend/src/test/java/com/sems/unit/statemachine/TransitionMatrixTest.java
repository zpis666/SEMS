package com.sems.unit.statemachine;

import com.sems.common.BizException;
import com.sems.common.ErrorCode;
import com.sems.config.SemsProperties;
import com.sems.module.allocation.rule.AllocationCompleter;
import com.sems.module.allocation.rule.AllocationTransitionRules;
import com.sems.module.allocation.mapper.AllocationDetailMapper;
import com.sems.module.allocation.mapper.AllocationOrderMapper;
import com.sems.module.bag.rule.BagTransitionRules;
import com.sems.module.station.service.StationService;
import com.sems.module.disinfect.mapper.DisinfectRecordMapper;
import com.sems.module.disinfect.rule.DisinfectTransitionRules;
import com.sems.module.maintenance.mapper.MaintenanceRecordMapper;
import com.sems.module.maintenance.rule.MaintenanceTransitionRules;
import com.sems.module.maintenance.service.MaintenanceRecordWriter;
import com.sems.module.order.repo.OrderRepo;
import com.sems.module.order.rules.OrderTransitionRules;
import com.sems.module.recycle.rules.RecycleTransitionRules;
import com.sems.module.station.mapper.StationMapper;
import com.sems.push.PushService;
import com.sems.security.DataScopeChecker;
import com.sems.security.Role;
import com.sems.statemachine.BagEvent;
import com.sems.statemachine.BagSnapshot;
import com.sems.statemachine.BagStateMachine;
import com.sems.statemachine.BagStatus;
import com.sems.statemachine.BagTransferLogMapper;
import com.sems.statemachine.Operator;
import com.sems.statemachine.StateMachineMapper;
import com.sems.statemachine.TransitionRegistry;
import com.sems.statemachine.TransitionRule;
import com.sems.statemachine.TransitionRuleProvider;
import com.sems.stock.StockGate;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.Arguments;
import org.junit.jupiter.params.provider.MethodSource;
import org.springframework.transaction.PlatformTransactionManager;

import java.time.Clock;
import java.time.Instant;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import java.util.stream.Stream;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

/**
 * 基线 4.3 转移表的全组合矩阵：20 个合法组合逐条核对，8×15 个非建档组合中其余 101 个拒绝（4001）。
 * 使用真实的各模块 {@link TransitionRuleProvider}，依赖全部 Mock。
 */
class TransitionMatrixTest {

    private static final int LEGAL_COUNT = 20;
    private static final int ILLEGAL_NON_CREATE_COUNT = 101;

    /** 基线 4.3 合法组合：编号、事件、前态（CREATE 为 null）、目标态、执行角色。 */
    record Expected(String id, BagEvent event, BagStatus from, BagStatus to, Set<Role> roles) {
        @Override
        public String toString() {
            return id + "(" + from + "," + event + ")";
        }
    }

    private static final Set<Role> STATION = Set.of(Role.STATION_ADMIN);
    private static final Set<Role> PLATFORM = Set.of(Role.PLATFORM_ADMIN);
    private static final Set<Role> USER = Set.of(Role.USER);

    private static final List<Expected> LEGAL = List.of(
            new Expected("T00", BagEvent.CREATE, null, BagStatus.PENDING_IN, PLATFORM),
            new Expected("T01", BagEvent.STOCK_IN, BagStatus.PENDING_IN, BagStatus.IDLE, STATION),
            new Expected("T02", BagEvent.BORROW, BagStatus.IDLE, BagStatus.DELIVERING, USER),
            new Expected("T03", BagEvent.CANCEL, BagStatus.DELIVERING, BagStatus.IDLE, USER),
            new Expected("T04", BagEvent.START_USE, BagStatus.DELIVERING, BagStatus.DELIVERING, USER),
            new Expected("T05", BagEvent.DECLARE_RETURN, BagStatus.DELIVERING, BagStatus.DELIVERING, USER),
            new Expected("T06", BagEvent.RECYCLE, BagStatus.DELIVERING, BagStatus.RECYCLING, STATION),
            new Expected("T07", BagEvent.RECYCLE_UNUSED, BagStatus.DELIVERING, BagStatus.IDLE, STATION),
            new Expected("T08", BagEvent.RECYCLE, BagStatus.LOST, BagStatus.RECYCLING, STATION),
            new Expected("T09", BagEvent.DISINFECT_PASS, BagStatus.RECYCLING, BagStatus.IDLE, STATION),
            new Expected("T10", BagEvent.DISINFECT_FAIL, BagStatus.RECYCLING, BagStatus.REPAIRING, STATION),
            new Expected("T11", BagEvent.REPAIR, BagStatus.IDLE, BagStatus.REPAIRING, STATION),
            new Expected("T12", BagEvent.REPAIR_DONE, BagStatus.REPAIRING, BagStatus.RECYCLING, STATION),
            new Expected("T13", BagEvent.SCRAP, BagStatus.IDLE, BagStatus.SCRAPPED, STATION),
            new Expected("T13", BagEvent.SCRAP, BagStatus.RECYCLING, BagStatus.SCRAPPED, STATION),
            new Expected("T13", BagEvent.SCRAP, BagStatus.REPAIRING, BagStatus.SCRAPPED, STATION),
            new Expected("T14", BagEvent.TRANSFER_OUT, BagStatus.IDLE, BagStatus.TRANSFERRING, STATION),
            new Expected("T15", BagEvent.TRANSFER_IN, BagStatus.TRANSFERRING, BagStatus.IDLE, STATION),
            new Expected("T16", BagEvent.CONFIRM_LOST, BagStatus.DELIVERING, BagStatus.LOST, PLATFORM),
            new Expected("T17", BagEvent.CONFIRM_LOST, BagStatus.TRANSFERRING, BagStatus.LOST, PLATFORM));

    private static final TransitionRegistry REGISTRY = buildRegistry();

    private static TransitionRegistry buildRegistry() {
        DataScopeChecker scope = mock(DataScopeChecker.class);
        List<TransitionRuleProvider> providers = List.of(
                new BagTransitionRules(mock(StationService.class), scope),
                new MaintenanceTransitionRules(scope, mock(MaintenanceRecordWriter.class)),
                new DisinfectTransitionRules(scope, mock(DisinfectRecordMapper.class),
                        mock(MaintenanceRecordMapper.class)),
                new AllocationTransitionRules(mock(AllocationOrderMapper.class), mock(AllocationDetailMapper.class),
                        mock(AllocationCompleter.class), scope, new SemsProperties()),
                new OrderTransitionRules(mock(OrderRepo.class), mock(StationMapper.class), new SemsProperties()),
                new RecycleTransitionRules(mock(OrderRepo.class), mock(StationMapper.class)));
        return new TransitionRegistry(providers);
    }

    private static boolean isLegal(BagStatus from, BagEvent event) {
        return LEGAL.stream().anyMatch(e -> e.from() == from && e.event() == event);
    }

    /** 8 状态 × 15 个非 CREATE 事件 = 120 个组合中的非法组合（应为 101 个）。 */
    static List<Arguments> illegalNonCreateCombos() {
        List<Arguments> result = new ArrayList<>();
        for (BagStatus status : BagStatus.values()) {
            for (BagEvent event : BagEvent.values()) {
                if (event != BagEvent.CREATE && !isLegal(status, event)) {
                    result.add(Arguments.of(status, event));
                }
            }
        }
        return result;
    }

    static Stream<Expected> legalCombos() {
        return LEGAL.stream();
    }

    @Test
    void registryHoldsExactlyTwentyLegalCombinations() {
        assertThat(REGISTRY.size()).isEqualTo(LEGAL_COUNT);
        assertThat(REGISTRY.allRules()).hasSize(LEGAL_COUNT);
    }

    @Test
    void legalTableHasTwentyRowsAndMatchesRegistry() {
        assertThat(LEGAL).hasSize(LEGAL_COUNT);
        assertThat(LEGAL.stream().map(e -> e.from() + "|" + e.event()).distinct()).hasSize(LEGAL_COUNT);
    }

    @ParameterizedTest(name = "{0}")
    @MethodSource("legalCombos")
    void legalCombinationMatchesBaseline(Expected expected) {
        TransitionRule rule = REGISTRY.find(expected.from(), expected.event()).orElseThrow();

        assertThat(rule.getId()).isEqualTo(expected.id());
        assertThat(rule.getEvent()).isEqualTo(expected.event());
        assertThat(rule.getFrom()).isEqualTo(expected.from());
        assertThat(rule.getTo()).isEqualTo(expected.to());
        assertThat(rule.getRoles()).isEqualTo(expected.roles());
    }

    @Test
    void illegalNonCreateCombinationsAreExactlyOneHundredAndOne() {
        List<Arguments> illegal = illegalNonCreateCombos();

        assertThat(BagStatus.values()).hasSize(8);
        assertThat(BagEvent.values().length - 1).isEqualTo(15);
        assertThat(illegal).hasSize(ILLEGAL_NON_CREATE_COUNT);
        long legalNonCreate = LEGAL.stream().filter(e -> e.event() != BagEvent.CREATE).count();
        assertThat(legalNonCreate).isEqualTo(LEGAL_COUNT - 1);
        assertThat(BagStatus.values().length * (BagEvent.values().length - 1))
                .isEqualTo(legalNonCreate + ILLEGAL_NON_CREATE_COUNT);
    }

    @ParameterizedTest(name = "{0}+{1} 拒绝")
    @MethodSource("illegalNonCreateCombos")
    void illegalCombinationIsNotRegistered(BagStatus status, BagEvent event) {
        assertThat(REGISTRY.find(status, event)).isEmpty();
    }

    @ParameterizedTest(name = "{0}+{1} 经状态机返回 4001")
    @MethodSource("illegalNonCreateCombos")
    void illegalCombinationThrowsIllegalTransitionThroughFire(BagStatus status, BagEvent event) {
        StateMachineMapper mapper = mock(StateMachineMapper.class);
        when(mapper.selectBagByCode("SJB-M-2611-00001-0")).thenReturn(
                new BagSnapshot(1L, "SJB-M-2611-00001-0", "M", 10L, status, 0, 5, 0, null));
        SemsProperties props = new SemsProperties();
        BagStateMachine machine = new BagStateMachine(mapper, mock(BagTransferLogMapper.class), REGISTRY,
                mock(StockGate.class), mock(PushService.class), mock(PlatformTransactionManager.class),
                Clock.fixed(Instant.parse("2026-11-01T02:00:00Z"), ZoneId.of("Asia/Shanghai")), props);
        Operator operator = new Operator(1L, Role.PLATFORM_ADMIN, null);

        assertThatThrownBy(() -> machine.fire("SJB-M-2611-00001-0", event, operator, null))
                .isInstanceOfSatisfying(BizException.class,
                        e -> assertThat(e.getErrorCode()).isEqualTo(ErrorCode.ILLEGAL_TRANSITION));
    }
}
