package com.sems.statemachine;

/** 状态机内部使用的袋快照（只读）。module.bag 的查询实体不进入状态机（SDS 2.6 裁决）。 */
public record BagSnapshot(Long id, String bagCode, String spec, Long stationId, BagStatus status,
                          Integer useCount, Integer maxUseCount, Integer version, String batchNo) {
}
