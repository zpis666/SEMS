package com.sems.module.order.dto;

import com.sems.common.ValidBagCode;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;

/** 扫码取袋请求（A30）。clientRequestId 为客户端生成的 UUID，重试复用（基线 5.2）。 */
public record BorrowReq(
        @NotBlank @ValidBagCode String bagCode,
        @NotBlank @Pattern(regexp = "PICKUP|SEND", message = "订单类型只能是 PICKUP 或 SEND") String orderType,
        @NotBlank @Pattern(regexp = "[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}",
                message = "clientRequestId 须为 UUID") String clientRequestId) {
}
