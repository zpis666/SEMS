package com.sems.module.allocation.dto;

import java.util.List;

/**
 * 调拨出库（A47）。bagCodes 可为空，但此时 finish 必须为 true（只点"出库完成"）。
 */
public record DispatchReq(List<String> bagCodes, boolean finish) {
}
