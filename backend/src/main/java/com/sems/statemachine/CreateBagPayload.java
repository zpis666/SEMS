package com.sems.statemachine;

/** T00 建档载荷。袋码由调用方生成（P3-A），状态机只负责插入与记录流转。 */
public record CreateBagPayload(String spec, Long stationId, int maxUseCount, String batchNo)
        implements TransitionPayload {
}
