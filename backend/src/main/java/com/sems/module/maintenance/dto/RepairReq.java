package com.sems.module.maintenance.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

/** 报修请求（T11）。 */
public record RepairReq(
        @NotBlank(message = "破损描述必填") @Size(max = 200, message = "破损描述不超过 200 字符") String description) {
}
