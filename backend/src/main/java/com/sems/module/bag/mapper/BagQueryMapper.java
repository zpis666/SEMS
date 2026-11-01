package com.sems.module.bag.mapper;

import com.sems.module.bag.dto.BagTraceVO;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;

import java.util.List;

/** 袋模块的只读查询（只用 #{}）。bag 与 bag_transfer_log 只读，写入只经状态机。 */
@Mapper
public interface BagQueryMapper {

    /** 同规格同月的当前最大袋码，无则 null；prefix 形如 SJB-M-2611-。 */
    @Select("SELECT MAX(bag_code) FROM bag WHERE bag_code LIKE CONCAT(#{prefix}, '%')")
    String selectMaxBagCode(@Param("prefix") String prefix);

    /** 当日最大建档批次号，供 SerialNoGenerator 初始化计数；prefix 形如 BB20261101。 */
    @Select("SELECT MAX(batch_no) FROM bag WHERE batch_no LIKE CONCAT(#{prefix}, '%')")
    String selectMaxBatchNo(@Param("prefix") String prefix);

    @Select("SELECT bag_code FROM bag WHERE batch_no = #{batchNo} ORDER BY bag_code")
    List<String> selectCodesByBatch(@Param("batchNo") String batchNo);

    /** 流转追溯时间线（SDS 5.4.4），按 (bag_code, created_at) 索引排序。 */
    @Select("SELECT l.created_at, l.from_status, l.to_status, l.event, l.station_id, "
            + "s.name AS station_name, u.nickname AS operator_nickname, l.operator_role, "
            + "l.ref_type, l.ref_no, l.remark "
            + "FROM bag_transfer_log l "
            + "LEFT JOIN station s ON s.id = l.station_id "
            + "LEFT JOIN sys_user u ON u.id = l.operator_id "
            + "WHERE l.bag_code = #{bagCode} "
            + "ORDER BY l.created_at, l.id")
    List<BagTraceVO> selectTrace(@Param("bagCode") String bagCode);
}
