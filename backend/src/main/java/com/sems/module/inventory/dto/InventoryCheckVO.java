package com.sems.module.inventory.dto;

import java.time.LocalDateTime;

/** 盘点结果（提交与查询共用）。missing、extra 来自 InventoryDiff。 */
public record InventoryCheckVO(
        String checkNo,
        Long stationId,
        int bookCount,
        int actualCount,
        int diffCount,
        InventoryDiff diff,
        String remark,
        LocalDateTime createdAt) {
}
