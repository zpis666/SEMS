package com.sems.module.order.rules;

import java.util.List;

/** 订单状态与类型（基线 4.2，SDS 3.5）。 */
public final class OrderStatus {

    public static final String PENDING_USE = "PENDING_USE";
    public static final String IN_USE = "IN_USE";
    public static final String RETURNING = "RETURNING";
    public static final String FINISHED = "FINISHED";
    public static final String CANCELLED = "CANCELLED";
    public static final String LOST = "LOST";

    /** 在持状态（基线 4.2 额度口径）。 */
    public static final List<String> HOLDING = List.of(PENDING_USE, IN_USE, RETURNING);

    public static final String TYPE_PICKUP = "PICKUP";
    public static final String TYPE_SEND = "SEND";

    private OrderStatus() {
    }
}
