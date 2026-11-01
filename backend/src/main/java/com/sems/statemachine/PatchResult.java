package com.sems.statemachine;

/**
 * 规则对 bag 行的变更：stationId 为空表示不变；useCountDelta 只在 T06 为 +1。
 */
public record PatchResult(Long stationId, int useCountDelta) {

    private static final PatchResult NONE = new PatchResult(null, 0);

    public static PatchResult none() {
        return NONE;
    }

    public static PatchResult of(Long stationId, int useCountDelta) {
        return new PatchResult(stationId, useCountDelta);
    }
}
