package com.sems.module.maintenance.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

/** 报废请求（T13）。 */
public record ScrapReq(
        @NotBlank(message = "报废原因必填") @Size(max = 200, message = "报废原因不超过 200 字符") String reason) {
}
