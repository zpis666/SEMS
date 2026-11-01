package com.sems.statemachine;

import com.sems.push.PushMessage;
import com.sems.stock.StockAdjust;
import lombok.Getter;
import lombok.Setter;

import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * 单次转移的运行期上下文（SDS 3.4.2）。Guard、Action 共享；跨模块数据经 attr 交换，
 * 状态机不认识订单等模块实体。
 */
public final class TransitionContext {

    private BagSnapshot bag;
    private final BagEvent event;
    private final TransitionRule rule;
    private final Operator operator;
    private final TransitionPayload payload;
    private final LocalDateTime now;

    /** 写入 bag_transfer_log 的关联单据，默认 NONE。 */
    @Getter
    @Setter
    private String refType = "NONE";
    @Getter
    @Setter
    private String refNo;
    @Getter
    @Setter
    private String remark;

    private final List<StockAdjust> stockAdjusts = new ArrayList<>();
    private final List<PushMessage> pushes = new ArrayList<>();
    private final Map<String, Object> attrs = new HashMap<>();

    public TransitionContext(BagSnapshot bag, BagEvent event, TransitionRule rule, Operator operator,
                             TransitionPayload payload, LocalDateTime now) {
        this.bag = bag;
        this.event = event;
        this.rule = rule;
        this.operator = operator;
        this.payload = payload;
        this.now = now;
    }

    /** 当前袋快照（转移前）；T00 在插入后绑定为新袋。 */
    public BagSnapshot bag() {
        return bag;
    }

    void bindBag(BagSnapshot created) {
        this.bag = created;
    }

    public BagEvent event() {
        return event;
    }

    public TransitionRule rule() {
        return rule;
    }

    public Operator operator() {
        return operator;
    }

    public TransitionPayload payload() {
        return payload;
    }

    /** 按类型取载荷；载荷为空返回 null，类型不符属编程错误，抛 IllegalStateException。 */
    public <T> T payload(Class<T> type) {
        if (payload == null) {
            return null;
        }
        if (!type.isInstance(payload)) {
            throw new IllegalStateException("转移载荷类型不符：期望 " + type.getSimpleName()
                    + "，实际 " + payload.getClass().getSimpleName());
        }
        return type.cast(payload);
    }

    public LocalDateTime now() {
        return now;
    }

    public List<StockAdjust> stockAdjusts() {
        return stockAdjusts;
    }

    public List<PushMessage> pushes() {
        return pushes;
    }

    /** 跨模块交换数据用，如 Guard 把订单放入上下文供 Action 使用。 */
    public void putAttr(String key, Object value) {
        attrs.put(key, value);
    }

    public <T> T attr(String key, Class<T> type) {
        return type.cast(attrs.get(key));
    }
}
