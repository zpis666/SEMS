package com.sems.statemachine;

/** 出入库方向（基线 4.3）：只记录实物是否进出站点，不等于可用库存增减。 */
public enum StockDirection {
    IN,
    OUT,
    NONE
}
