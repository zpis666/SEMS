package com.sems.module.stats.dto;

import java.math.BigDecimal;
import java.util.Map;

/**
 * 看板 KPI（A52，SDS 7.7.1）。statusDistribution 的键为 BagStatus 名，8 态全部给出（缺失补 0）。
 */
public record OverviewVO(
        long totalBags,
        Map<String, Long> statusDistribution,
        long todayBorrowCount,
        long holdingOrderCount,
        long overdueOrderCount,
        BigDecimal turnover30d) {
}
