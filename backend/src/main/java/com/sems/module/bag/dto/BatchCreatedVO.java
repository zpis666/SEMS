package com.sems.module.bag.dto;

import java.util.List;

/** 批量建档结果。 */
public record BatchCreatedVO(String batchNo, int count, List<String> bagCodes) {
}
