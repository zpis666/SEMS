package com.sems.module.allocation.dto;

import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

/** 创建调拨单（A44）。 */
public record CreateAllocationReq(
        @NotNull Long fromStationId,
        @NotNull Long toStationId,
        @NotNull @Min(1) Integer plannedCount,
        @Size(max = 200) String remark) {
}
