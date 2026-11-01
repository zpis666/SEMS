package com.sems.module.allocation.dto;

import com.sems.module.allocation.entity.AllocationOrder;

import java.time.LocalDateTime;

/** 调拨单出参。 */
public record AllocationVO(
        Long id,
        String allocationNo,
        Long fromStationId,
        Long toStationId,
        Integer plannedCount,
        Integer shippedCount,
        Integer receivedCount,
        String status,
        Boolean dispatchFinished,
        LocalDateTime dispatchedAt,
        LocalDateTime completedAt,
        String remark,
        LocalDateTime createdAt) {

    public static AllocationVO of(AllocationOrder o) {
        return new AllocationVO(o.getId(), o.getAllocationNo(), o.getFromStationId(), o.getToStationId(),
                o.getPlannedCount(), o.getShippedCount(), o.getReceivedCount(), o.getStatus(),
                o.getDispatchFinished(), o.getDispatchedAt(), o.getCompletedAt(), o.getRemark(), o.getCreatedAt());
    }
}
