package com.sems.module.order.dto;

import jakarta.validation.constraints.NotNull;

/** 申报归还请求（A33）。 */
public record ReturnReq(@NotNull Long returnStationId) {
}
