package com.sems.module.station.mapper;

import com.sems.module.station.dto.StationVO;
import com.sems.module.station.dto.StationWarningVO;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;

import java.util.List;
import java.util.Map;

/** 站点模块的只读聚合查询（只用 #{}）。bag 表只读，不写。 */
@Mapper
public interface StationQueryMapper {

    /** 站点列表含可用库存；enabledOnly=1 时只返回启用站点。 */
    @Select("SELECT s.id, s.station_code, s.name, s.address, s.open_hours, s.warn_threshold, s.status, "
            + "(SELECT COUNT(*) FROM bag b WHERE b.station_id = s.id AND b.status = 'IDLE') AS available "
            + "FROM station s "
            + "WHERE (#{enabledOnly} = 0 OR s.status = 'ENABLED') "
            + "ORDER BY s.id")
    List<StationVO> selectWithAvailable(@Param("enabledOnly") int enabledOnly);

    @Select("SELECT COUNT(*) FROM bag WHERE station_id = #{stationId} AND status = 'IDLE'")
    long countIdle(@Param("stationId") long stationId);

    /** 站点各状态袋数，列 status、cnt。 */
    @Select("SELECT status, COUNT(*) AS cnt FROM bag WHERE station_id = #{stationId} GROUP BY status")
    List<Map<String, Object>> countByStatus(@Param("stationId") long stationId);

    /** 停用前置（SDS 5.3.2）：非终态袋数。 */
    @Select("SELECT COUNT(*) FROM bag WHERE station_id = #{stationId} AND status NOT IN ('SCRAPPED', 'LOST')")
    long countOpenBags(@Param("stationId") long stationId);

    /** 启用站点中 available < warn_threshold，一条聚合 SQL。 */
    @Select("SELECT s.id, s.station_code, s.name, s.warn_threshold, "
            + "COUNT(b.id) AS available "
            + "FROM station s LEFT JOIN bag b ON b.station_id = s.id AND b.status = 'IDLE' "
            + "WHERE s.status = 'ENABLED' "
            + "GROUP BY s.id, s.station_code, s.name, s.warn_threshold "
            + "HAVING COUNT(b.id) < s.warn_threshold "
            + "ORDER BY s.id")
    List<StationWarningVO> selectWarnings();
}
