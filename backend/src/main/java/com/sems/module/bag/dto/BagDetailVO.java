package com.sems.module.bag.dto;

import com.sems.statemachine.BagStatus;
import lombok.Data;

import java.time.LocalDateTime;

/**
 * 袋详情。用户（及他站站管）扫码只返回最小字段（SDS 5.2.2）：其余字段为 null，由 non_null 省略。
 */
@Data
public class BagDetailVO {

    private String bagCode;
    private String spec;
    private BagStatus status;
    private Long stationId;
    private String stationName;
    private Boolean borrowable;

    // 以下仅平台管理员与本站站管可见
    private Long id;
    private Integer useCount;
    private Integer maxUseCount;
    private String batchNo;
    private LocalDateTime createdAt;
    private LocalDateTime updatedAt;
}
