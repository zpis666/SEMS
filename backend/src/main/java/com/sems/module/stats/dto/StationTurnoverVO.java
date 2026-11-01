package com.sems.module.stats.dto;

import java.math.BigDecimal;

/** 站点周转率（A55，基线第 6 章）。turnover 两位小数，HALF_UP；分母为 0 时为 0.00。 */
public record StationTurnoverVO(
        long stationId,
        String stationName,
        long finishedCount,
        long circulatingCount,
        BigDecimal turnover) {
}
