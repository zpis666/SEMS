package com.sems.module.bag.dto;

import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;

/** 批量建档请求（T00）。count 上限 C-08 由服务层按配置校验。 */
public record BatchCreateReq(
        @NotNull(message = "站点不能为空") Long stationId,
        @NotBlank(message = "规格不能为空") @Pattern(regexp = "[SML]", message = "规格只能是 S、M、L") String spec,
        @NotNull(message = "数量不能为空") @Min(value = 1, message = "数量须不小于 1") Integer count) {
}
