package com.sems.module.order.dto;

import java.util.List;

/** 订单详情（A35）：订单字段 + 袋流转时间线（基线 5.2.2）。 */
public record OrderDetailVO(OrderVO order, List<TimelineVO> timeline) {
}
