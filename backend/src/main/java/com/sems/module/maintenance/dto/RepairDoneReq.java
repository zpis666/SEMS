package com.sems.module.maintenance.dto;

import jakarta.validation.constraints.Size;

/** 修复完成请求（T12），备注可空。 */
public record RepairDoneReq(@Size(max = 300, message = "备注不超过 300 字符") String remark) {
}
