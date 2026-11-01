package com.sems.module.inventory.dto;

import jakarta.validation.constraints.Size;

import java.util.List;

/** 提交盘点（A42）：实盘袋码清单，袋码校验由 BatchExecutor 统一处理。 */
public record InventoryCheckReq(List<String> bagCodes, @Size(max = 200) String remark) {
}
