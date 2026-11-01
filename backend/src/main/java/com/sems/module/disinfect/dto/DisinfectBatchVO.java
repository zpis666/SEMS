package com.sems.module.disinfect.dto;

import com.sems.common.BatchItem;

import java.util.List;

/** 消毒批量响应（SDS 5.4.5）：批次号加批量信封。 */
public record DisinfectBatchVO(String batchNo, int total, int success, int failed, List<BatchItem> items) {
}
