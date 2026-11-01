package com.sems.module.stats.dto;

import java.util.List;

/** 库存分布（A54，SDS 7.7.3）。终态不计；series 按非终态状态堆叠，data 与 stations 等长。 */
public record StockDistributionVO(List<String> stations, List<Series> series) {

    public record Series(String status, List<Long> data) {
    }
}
