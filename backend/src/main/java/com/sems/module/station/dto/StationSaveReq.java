package com.sems.module.station.dto;

import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

/** 新建与修改站点共用的请求体。 */
public record StationSaveReq(
        @NotBlank(message = "站点编码不能为空") @Size(max = 20, message = "站点编码不超过 20 字符") String stationCode,
        @NotBlank(message = "站点名称不能为空") @Size(max = 50, message = "站点名称不超过 50 字符") String name,
        @NotBlank(message = "地址不能为空") @Size(max = 200, message = "地址不超过 200 字符") String address,
        @Size(max = 50, message = "营业时间不超过 50 字符") String openHours,
        @NotNull(message = "预警阈值不能为空") @Min(value = 0, message = "预警阈值不能小于 0") Integer warnThreshold) {
}
