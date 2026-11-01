package com.sems.statemachine;

/**
 * 带客户端幂等键的载荷。仅在提交结果未知时据此回查订单（基线 4.5 第 6 步，SDS 7.2.4）。
 */
public interface IdempotentPayload extends TransitionPayload {

    String clientRequestId();
}
