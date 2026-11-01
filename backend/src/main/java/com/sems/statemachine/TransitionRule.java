package com.sems.statemachine;

import com.sems.common.BizException;
import com.sems.common.ErrorCode;
import com.sems.security.Role;
import com.sems.stock.StockAdjust;

import java.util.Arrays;
import java.util.EnumSet;
import java.util.List;
import java.util.Set;

/**
 * 一条转移规则，对应基线 4.3 转移表的一行（SDS 3.4.2）。
 * T13 对三个前态各一条，因此以 (前态, 事件) 区分，编号可重复。
 */
public final class TransitionRule {

    private final String id;
    private final BagEvent event;
    private final BagStatus from;
    private final BagStatus to;
    private final Set<Role> roles;
    private final Guard guard;
    private final BagPatch patch;
    private final Action action;
    private final StockAdjuster stock;

    private TransitionRule(Builder b) {
        this.id = b.id;
        this.event = b.event;
        this.from = b.from;
        this.to = b.to;
        this.roles = EnumSet.copyOf(b.roles);
        this.guard = b.guard;
        this.patch = b.patch;
        this.action = b.action;
        this.stock = b.stock;
    }

    public static Builder of(String id) {
        return new Builder(id);
    }

    /** 角色不符抛 2001。 */
    public void requireRole(Operator operator) {
        if (operator == null || operator.role() == null || !roles.contains(operator.role())) {
            throw new BizException(ErrorCode.FORBIDDEN_ROLE);
        }
    }

    public String getId() {
        return id;
    }

    public BagEvent getEvent() {
        return event;
    }

    /** T00 为 null。 */
    public BagStatus getFrom() {
        return from;
    }

    public BagStatus getTo() {
        return to;
    }

    public Set<Role> getRoles() {
        return roles;
    }

    public Guard getGuard() {
        return guard;
    }

    public BagPatch getPatch() {
        return patch;
    }

    public Action getAction() {
        return action;
    }

    public StockAdjuster getStock() {
        return stock;
    }

    /** 前置校验：只读 DB，不满足抛 BizException。 */
    @FunctionalInterface
    public interface Guard {
        void check(TransitionContext ctx);
    }

    @FunctionalInterface
    public interface BagPatch {
        PatchResult compute(TransitionContext ctx);
    }

    /** 事务内副作用：订单联动、记录表写入。 */
    @FunctionalInterface
    public interface Action {
        void apply(TransitionContext ctx);
    }

    /** 提交后 Redis 库存调整清单。 */
    @FunctionalInterface
    public interface StockAdjuster {
        List<StockAdjust> compute(TransitionContext ctx);
    }

    public static final class Builder {

        private final String id;
        private BagEvent event;
        private BagStatus from;
        private BagStatus to;
        private final Set<Role> roles = EnumSet.noneOf(Role.class);
        private Guard guard = ctx -> { };
        private BagPatch patch = ctx -> PatchResult.none();
        private Action action = ctx -> { };
        private StockAdjuster stock = ctx -> List.of();

        private Builder(String id) {
            this.id = id;
        }

        public Builder event(BagEvent event) {
            this.event = event;
            return this;
        }

        public Builder from(BagStatus from) {
            this.from = from;
            return this;
        }

        public Builder to(BagStatus to) {
            this.to = to;
            return this;
        }

        public Builder roles(Role... roles) {
            this.roles.addAll(Arrays.asList(roles));
            return this;
        }

        public Builder guard(Guard guard) {
            this.guard = guard;
            return this;
        }

        public Builder patch(BagPatch patch) {
            this.patch = patch;
            return this;
        }

        public Builder action(Action action) {
            this.action = action;
            return this;
        }

        public Builder stock(StockAdjuster stock) {
            this.stock = stock;
            return this;
        }

        public TransitionRule build() {
            if (event == null || to == null) {
                throw new IllegalStateException(id + "：事件与目标态必填");
            }
            if ((from == null) != (event == BagEvent.CREATE)) {
                throw new IllegalStateException(id + "：只有 CREATE 可以没有前态");
            }
            if (roles.isEmpty()) {
                throw new IllegalStateException(id + "：至少需要一个执行角色");
            }
            return new TransitionRule(this);
        }
    }
}
