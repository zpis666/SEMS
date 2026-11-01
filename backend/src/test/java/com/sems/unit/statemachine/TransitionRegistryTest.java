package com.sems.unit.statemachine;

import com.sems.security.Role;
import com.sems.statemachine.BagEvent;
import com.sems.statemachine.BagStatus;
import com.sems.statemachine.TransitionRegistry;
import com.sems.statemachine.TransitionRule;
import com.sems.statemachine.TransitionRuleProvider;
import org.junit.jupiter.api.Test;

import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class TransitionRegistryTest {

    private static TransitionRule rule(String id, BagEvent event, BagStatus from, BagStatus to) {
        return TransitionRule.of(id).event(event).from(from).to(to).roles(Role.PLATFORM_ADMIN).build();
    }

    private static List<TransitionRuleProvider> providers(TransitionRule... rules) {
        return List.of(() -> List.of(rules));
    }

    @Test
    void findReturnsRegisteredRuleAndEmptyForUnknownCombination() {
        TransitionRule repair = rule("R1", BagEvent.REPAIR, BagStatus.IDLE, BagStatus.REPAIRING);
        TransitionRegistry registry = new TransitionRegistry(providers(repair));

        assertThat(registry.find(BagStatus.IDLE, BagEvent.REPAIR)).contains(repair);
        assertThat(registry.find(BagStatus.LOST, BagEvent.REPAIR)).isEmpty();
        assertThat(registry.find(null, BagEvent.REPAIR)).isEmpty();
        assertThat(registry.size()).isEqualTo(1);
    }

    @Test
    void createRuleIsFoundWithoutFromStatus() {
        TransitionRule create = TransitionRule.of("T00").event(BagEvent.CREATE).to(BagStatus.PENDING_IN)
                .roles(Role.PLATFORM_ADMIN).build();
        TransitionRegistry registry = new TransitionRegistry(providers(create));

        assertThat(registry.find(null, BagEvent.CREATE)).contains(create);
        assertThat(registry.size()).isEqualTo(1);
        assertThat(registry.allRules()).containsExactly(create);
    }

    @Test
    void duplicateFromEventFailsFast() {
        TransitionRule a = rule("R1", BagEvent.REPAIR, BagStatus.IDLE, BagStatus.REPAIRING);
        TransitionRule b = rule("R2", BagEvent.REPAIR, BagStatus.IDLE, BagStatus.SCRAPPED);

        assertThatThrownBy(() -> new TransitionRegistry(providers(a, b)))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("重复注册");
    }

    @Test
    void duplicateCreateFailsFast() {
        TransitionRule a = TransitionRule.of("T00").event(BagEvent.CREATE).to(BagStatus.PENDING_IN)
                .roles(Role.PLATFORM_ADMIN).build();
        TransitionRule b = TransitionRule.of("T00b").event(BagEvent.CREATE).to(BagStatus.PENDING_IN)
                .roles(Role.PLATFORM_ADMIN).build();

        assertThatThrownBy(() -> new TransitionRegistry(providers(a, b)))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("T00b");
    }

    @Test
    void sameEventFromDifferentStatusesIsAllowed() {
        TransitionRule fromIdle = rule("R13a", BagEvent.SCRAP, BagStatus.IDLE, BagStatus.SCRAPPED);
        TransitionRule fromRepairing = rule("R13b", BagEvent.SCRAP, BagStatus.REPAIRING, BagStatus.SCRAPPED);
        TransitionRegistry registry = new TransitionRegistry(providers(fromIdle, fromRepairing));

        assertThat(registry.size()).isEqualTo(2);
        assertThat(registry.find(BagStatus.REPAIRING, BagEvent.SCRAP)).contains(fromRepairing);
    }

    @Test
    void builderRejectsRuleWithoutRoles() {
        assertThatThrownBy(() -> TransitionRule.of("X").event(BagEvent.REPAIR).from(BagStatus.IDLE)
                .to(BagStatus.REPAIRING).build())
                .isInstanceOf(IllegalStateException.class);
    }

    @Test
    void builderRejectsFromlessNonCreateRule() {
        assertThatThrownBy(() -> TransitionRule.of("X").event(BagEvent.REPAIR).to(BagStatus.REPAIRING)
                .roles(Role.PLATFORM_ADMIN).build())
                .isInstanceOf(IllegalStateException.class);
    }
}
