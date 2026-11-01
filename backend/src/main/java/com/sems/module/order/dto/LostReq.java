package com.sems.module.order.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

/** 确认遗失请求（A37）。reason 上限 200，留出 T08 找回备注的 lost_reason 余量（VARCHAR(300)）。 */
public record LostReq(@NotBlank @Size(max = 200) String reason) {
}
