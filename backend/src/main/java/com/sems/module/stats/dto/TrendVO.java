package com.sems.module.stats.dto;

import java.util.List;

/** 订单趋势（A53，SDS 7.7.2）。dates 为 yyyy-MM-dd，三个序列与之等长并按日补 0。 */
public record TrendVO(List<String> dates, List<Long> pickup, List<Long> send, List<Long> finished) {
}
