package com.sems.statemachine;

import lombok.Data;

/** T00 插入参数；id 由 useGeneratedKeys 回填。 */
@Data
public class BagInsert {

    private Long id;
    private String bagCode;
    private String spec;
    private Long stationId;
    private int maxUseCount;
    private String batchNo;
}
