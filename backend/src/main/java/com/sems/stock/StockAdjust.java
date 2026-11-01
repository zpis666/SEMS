package com.sems.stock;

/** 提交后的库存增减（SDS 3.4.4）。delta 为 +1 或 -1。 */
public record StockAdjust(long stationId, int delta) {
}
