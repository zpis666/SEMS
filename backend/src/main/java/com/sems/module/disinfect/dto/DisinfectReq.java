package com.sems.module.disinfect.dto;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;

import java.util.List;

/** 消毒登记请求（SDS 5.4.5）。 */
public record DisinfectReq(
        @NotNull DisinfectMethod method,
        @NotEmpty @Valid List<DisinfectItem> items) {
}
