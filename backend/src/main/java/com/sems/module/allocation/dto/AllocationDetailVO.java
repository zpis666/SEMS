package com.sems.module.allocation.dto;

import java.util.List;

/** 调拨单详情（A46）：单据头加明细列表。 */
public record AllocationDetailVO(AllocationVO order, List<AllocationItemVO> items) {
}
