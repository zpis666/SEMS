package com.sems.module.order.rules;

import com.sems.statemachine.IdempotentPayload;
import com.sems.statemachine.TransitionPayload;

/** 订单相关转移的载荷（SDS 3.4.2）。除取袋外均携带订单号，规则据此校验在持订单。 */
public final class OrderPayloads {

    private OrderPayloads() {
    }

    /** T02 取袋。 */
    public record BorrowPayload(String orderType, String clientRequestId) implements IdempotentPayload {

        @Override
        public String clientRequestId() {
            return clientRequestId;
        }
    }

    /** T03 撤回。 */
    public record OrderRefPayload(String orderNo) implements TransitionPayload {
    }

    /** T04 启用登记；字段按订单类型取舍，校验在规则守卫中做（基线 4.4）。 */
    public record StartUsePayload(String orderNo, String pickupCodes, Integer parcelCount, String expressCompany,
                                  String trackingNo, String recipientName, String recipientPhone)
            implements TransitionPayload {
    }

    /** T05 申报归还。 */
    public record ReturnPayload(String orderNo, Long returnStationId) implements TransitionPayload {
    }

    /** T16 确认遗失。 */
    public record LostPayload(String orderNo, String reason) implements TransitionPayload {
    }
}
