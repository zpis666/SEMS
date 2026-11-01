package com.sems.unit.statemachine;

import com.sems.security.Role;
import com.sems.statemachine.BagEvent;
import com.sems.statemachine.BagStatus;
import com.sems.statemachine.BagSnapshot;
import com.sems.statemachine.Operator;
import com.sems.statemachine.TransitionContext;
import com.sems.statemachine.TransitionPayload;
import com.sems.statemachine.TransitionRule;
import org.junit.jupiter.api.Test;

import java.time.LocalDateTime;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/** 转移上下文：载荷按类型取值、属性交换、单据默认值（SDS 3.4.2）。 */
class TransitionContextTest {

    private static final LocalDateTime NOW = LocalDateTime.of(2026, 11, 1, 10, 0);

    private static TransitionRule rule() {
        return TransitionRule.of("T11").event(BagEvent.REPAIR).from(BagStatus.IDLE).to(BagStatus.REPAIRING)
                .roles(Role.STATION_ADMIN).build();
    }

    private static TransitionContext context(TransitionPayload payload) {
        BagSnapshot bag = new BagSnapshot(1L, "SJB-M-2611-00001-0", "M", 10L, BagStatus.IDLE, 0, 5, 0, null);
        return new TransitionContext(bag, BagEvent.REPAIR, rule(), new Operator(8L, Role.STATION_ADMIN, 10L),
                payload, NOW);
    }

    @Test
    void nullPayloadReturnsNullForAnyType() {
        TransitionContext ctx = context(null);

        assertThat(ctx.payload()).isNull();
        assertThat(ctx.payload(String.class)).isNull();
    }

    @Test
    void matchingPayloadTypeIsReturned() {
        TransitionPayload payload = new TransitionPayload() { };
        TransitionContext ctx = context(payload);

        assertThat(ctx.payload(TransitionPayload.class)).isSameAs(payload);
    }

    @Test
    void mismatchedPayloadTypeIsProgrammingError() {
        TransitionContext ctx = context(new TransitionPayload() { });

        assertThatThrownBy(() -> ctx.payload(String.class))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("转移载荷类型不符");
    }

    @Test
    void defaultsAndAccessorsReflectConstructorArguments() {
        TransitionContext ctx = context(null);

        assertThat(ctx.bag().bagCode()).isEqualTo("SJB-M-2611-00001-0");
        assertThat(ctx.event()).isEqualTo(BagEvent.REPAIR);
        assertThat(ctx.rule().getId()).isEqualTo("T11");
        assertThat(ctx.operator().userId()).isEqualTo(8L);
        assertThat(ctx.now()).isEqualTo(NOW);
        assertThat(ctx.getRefType()).isEqualTo("NONE");
        assertThat(ctx.getRefNo()).isNull();
        assertThat(ctx.getRemark()).isNull();
        assertThat(ctx.stockAdjusts()).isEmpty();
        assertThat(ctx.pushes()).isEmpty();
    }

    @Test
    void attributesRoundTripAcrossModules() {
        TransitionContext ctx = context(null);

        ctx.putAttr("order", "ORDER-1");

        assertThat(ctx.attr("order", String.class)).isEqualTo("ORDER-1");
        assertThat(ctx.attr("missing", String.class)).isNull();
    }
}
