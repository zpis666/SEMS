package com.sems.module.order.dto;

import java.util.List;

/** 我的订单（A34）：分页结果附在持袋数（基线 4.2 额度口径）。 */
public record MyOrderPageVO(List<OrderVO> records, long total, long pageNum, long pageSize, int holdingCount) {
}
