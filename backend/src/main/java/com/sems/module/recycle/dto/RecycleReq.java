package com.sems.module.recycle.dto;

import jakarta.validation.constraints.Size;

import java.util.List;

/** 回收确认请求（A38）。袋码数量与格式在 BatchExecutor.validateCodes 中校验（C-07，3001）。 */
public record RecycleReq(List<String> bagCodes, @Size(max = 200) String remark) {
}
