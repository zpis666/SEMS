package com.sems.module.station.dto;

import lombok.Data;

import java.util.Map;

/** 站点库存视图（SDS 5.3.2）。counts 含全部 8 个袋状态，缺失补 0。 */
@Data
public class StationInventoryVO {

    private Long stationId;
    private Map<String, Long> counts;
    private long available;
    private int warnThreshold;
    private boolean belowWarning;
}
