package com.sems.module.bag.dto;

import jakarta.validation.constraints.NotNull;

import java.util.List;

/** 新袋入库请求（T01）。袋码格式与数量由 BatchExecutor 统一校验（3001）。 */
public record StockInReq(@NotNull(message = "袋码清单不能为空") List<String> bagCodes) {
}
