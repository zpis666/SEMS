package com.sems.module.bag.dto;

import lombok.Data;

import java.time.LocalDateTime;

/** 流转追溯时间线的一行（SDS 5.4.4）。状态与事件以编码返回，前端自行译名。 */
@Data
public class BagTraceVO {

    private LocalDateTime createdAt;
    private String fromStatus;
    private String toStatus;
    private String event;
    private Long stationId;
    private String stationName;
    private String operatorNickname;
    private String operatorRole;
    private String refType;
    private String refNo;
    private String remark;
}
