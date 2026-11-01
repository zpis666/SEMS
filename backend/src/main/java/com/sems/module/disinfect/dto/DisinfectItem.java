package com.sems.module.disinfect.dto;

import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

/** 消毒逐袋结果。袋码格式由 BatchExecutor 在请求级统一校验。 */
public record DisinfectItem(
        String bagCode,
        @NotNull DisinfectResult result,
        @Size(max = 200) String defectDesc) {
}
