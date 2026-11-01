package com.sems.module.station.dto;

import lombok.Data;

/** 站点视图，available 为 DB 实时计数（不读 Redis）。 */
@Data
public class StationVO {

    private Long id;
    private String stationCode;
    private String name;
    private String address;
    private String openHours;
    private Integer warnThreshold;
    private String status;
    private long available;
}
