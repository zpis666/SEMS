package com.sems.statemachine;

/** 转移结果。before 在 T00 时为 null。 */
public record TransitionResult(BagSnapshot before, BagStatus to, String ruleId, TransitionContext ctx) {
}
