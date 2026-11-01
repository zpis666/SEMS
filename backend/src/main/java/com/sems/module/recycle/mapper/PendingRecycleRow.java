package com.sems.module.recycle.mapper;

import lombok.Data;

import java.time.LocalDateTime;

/** 待回收查询的原始行；userPhone 为明文，出参前必须掩码。 */
@Data
public class PendingRecycleRow {

    private String orderNo;
    private String bagCode;
    private String orderType;
    private LocalDateTime returnDeclaredAt;
    private String userPhone;
}
