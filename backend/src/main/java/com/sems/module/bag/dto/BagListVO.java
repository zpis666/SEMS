package com.sems.module.bag.dto;

import com.sems.statemachine.BagStatus;
import lombok.Data;

import java.time.LocalDateTime;

/** 袋台账条目。 */
@Data
public class BagListVO {

    private Long id;
    private String bagCode;
    private String spec;
    private Long stationId;
    private String stationName;
    private BagStatus status;
    private Integer useCount;
    private Integer maxUseCount;
    private String batchNo;
    private LocalDateTime createdAt;
}
