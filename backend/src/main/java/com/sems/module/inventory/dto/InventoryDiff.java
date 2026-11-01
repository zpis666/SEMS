package com.sems.module.inventory.dto;

import java.util.List;

/**
 * 盘点差异（SDS 5.3.4）。同时作为 diff_detail 的 JSON 结构。
 * missing：账面有、实盘无（盘亏）；extra：实盘有、账面无（盘盈），含他站袋、非 IDLE 袋与库中不存在的袋码。
 */
public record InventoryDiff(List<MissingItem> missing, List<ExtraItem> extra) {

    public record MissingItem(String bagCode) {
    }

    /** 不存在的袋码 status 为 NOT_FOUND，stationId 为空。 */
    public record ExtraItem(String bagCode, String status, Long stationId) {
    }
}
