package com.sems.module.station.dto;

import lombok.Data;

/** 低库存预警条目。 */
@Data
public class StationWarningVO {

    private Long id;
    private String stationCode;
    private String name;
    private long available;
    private Integer warnThreshold;
}
