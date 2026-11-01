package com.sems.unit.statemachine;

import com.sems.common.BizException;
import com.sems.common.ErrorCode;
import com.sems.security.Role;
import com.sems.statemachine.BagEvent;
import com.sems.statemachine.BagStatus;
import com.sems.statemachine.Operator;
import com.sems.statemachine.TransitionRule;
import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/** 规则值对象的构造校验与角色校验（SDS 3.4.2）。 */
class TransitionRuleTest {

    @Test
    void builderRejectsMissingEvent() {
        assertThatThrownBy(() -> TransitionRule.of("X").from(BagStatus.IDLE).to(BagStatus.REPAIRING)
                .roles(Role.STATION_ADMIN).build())
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("事件与目标态必填");
    }

    @Test
    void builderRejectsMissingTarget() {
        assertThatThrownBy(() -> TransitionRule.of("X").event(BagEvent.REPAIR).from(BagStatus.IDLE)
                .roles(Role.STATION_ADMIN).build())
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("事件与目标态必填");
    }

    @Test
    void builderRejectsCreateWithFromStatus() {
        assertThatThrownBy(() -> TransitionRule.of("X").event(BagEvent.CREATE).from(BagStatus.IDLE)
                .to(BagStatus.PENDING_IN).roles(Role.PLATFORM_ADMIN).build())
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("只有 CREATE 可以没有前态");
    }

    @Test
    void builderAcceptsCreateWithoutFromStatus() {
        TransitionRule rule = TransitionRule.of("T00").event(BagEvent.CREATE).to(BagStatus.PENDING_IN)
                .roles(Role.PLATFORM_ADMIN).build();

        assertThat(rule.getFrom()).isNull();
        assertThat(rule.getEvent()).isEqualTo(BagEvent.CREATE);
    }

    @Test
    void defaultGuardPatchActionAndStockAreNoOps() {
        TransitionRule rule = TransitionRule.of("T11").event(BagEvent.REPAIR).from(BagStatus.IDLE)
                .to(BagStatus.REPAIRING).roles(Role.STATION_ADMIN).build();

        assertThat(rule.getGuard()).isNotNull();
        assertThat(rule.getPatch()).isNotNull();
        assertThat(rule.getAction()).isNotNull();
        assertThat(rule.getStock()).isNotNull();
        assertThat(rule.getRoles()).containsExactly(Role.STATION_ADMIN);
    }

    @Test
    void requireRoleAcceptsListedRole() {
        TransitionRule rule = TransitionRule.of("T02").event(BagEvent.BORROW).from(BagStatus.IDLE)
                .to(BagStatus.DELIVERING).roles(Role.USER).build();

        assertThatCode(() -> rule.requireRole(new Operator(7L, Role.USER, null))).doesNotThrowAnyException();
    }

    @Test
    void requireRoleRejectsUnlistedRole() {
        TransitionRule rule = TransitionRule.of("T02").event(BagEvent.BORROW).from(BagStatus.IDLE)
                .to(BagStatus.DELIVERING).roles(Role.USER).build();

        assertThatThrownBy(() -> rule.requireRole(new Operator(8L, Role.STATION_ADMIN, 10L)))
                .isInstanceOfSatisfying(BizException.class,
                        e -> assertThat(e.getErrorCode()).isEqualTo(ErrorCode.FORBIDDEN_ROLE));
    }

    @Test
    void requireRoleRejectsNullOperator() {
        TransitionRule rule = TransitionRule.of("T02").event(BagEvent.BORROW).from(BagStatus.IDLE)
                .to(BagStatus.DELIVERING).roles(Role.USER).build();

        assertThatThrownBy(() -> rule.requireRole(null))
                .isInstanceOfSatisfying(BizException.class,
                        e -> assertThat(e.getErrorCode()).isEqualTo(ErrorCode.FORBIDDEN_ROLE));
    }

    @Test
    void requireRoleRejectsOperatorWithoutRole() {
        TransitionRule rule = TransitionRule.of("T02").event(BagEvent.BORROW).from(BagStatus.IDLE)
                .to(BagStatus.DELIVERING).roles(Role.USER).build();

        assertThatThrownBy(() -> rule.requireRole(new Operator(7L, null, null)))
                .isInstanceOfSatisfying(BizException.class,
                        e -> assertThat(e.getErrorCode()).isEqualTo(ErrorCode.FORBIDDEN_ROLE));
    }
}
