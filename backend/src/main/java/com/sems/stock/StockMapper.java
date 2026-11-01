package com.sems.stock;

import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;

import java.util.List;

/** 库存闸门所需的只读查询（基线 4.1 权威口径）。 */
@Mapper
public interface StockMapper {

    /** 站点可用库存：SELECT COUNT(*) FROM bag WHERE station_id=? AND status='IDLE'。 */
    @Select("SELECT COUNT(*) FROM bag WHERE station_id = #{stationId} AND status = 'IDLE'")
    long countIdle(@Param("stationId") long stationId);

    @Select("SELECT id FROM station")
    List<Long> listAllStationIds();
}
