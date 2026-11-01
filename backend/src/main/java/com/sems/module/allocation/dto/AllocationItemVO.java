package com.sems.module.allocation.dto;

import com.sems.module.allocation.entity.AllocationDetail;

import java.time.LocalDateTime;

/** 调拨明细出参。 */
public record AllocationItemVO(String bagCode, String status, LocalDateTime shippedAt, LocalDateTime receivedAt) {

    public static AllocationItemVO of(AllocationDetail d) {
        return new AllocationItemVO(d.getBagCode(), d.getStatus(), d.getShippedAt(), d.getReceivedAt());
    }
}
