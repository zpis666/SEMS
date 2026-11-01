package com.sems.module.recycle.dto;

import java.time.LocalDateTime;

/** 本站待回收条目（A39）。用户手机号已掩码。 */
public record PendingRecycleVO(
        String orderNo,
        String bagCode,
        String orderType,
        LocalDateTime returnDeclaredAt,
        String userPhoneMask) {
}
