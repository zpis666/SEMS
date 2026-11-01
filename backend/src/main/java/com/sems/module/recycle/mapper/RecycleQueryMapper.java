package com.sems.module.recycle.mapper;

import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;

import java.util.List;

/** 回收模块的只读查询（只用 #{}）。 */
@Mapper
public interface RecycleQueryMapper {

    @Select("SELECT id, status FROM bag WHERE bag_code = #{bagCode}")
    BagStatusRow findBagByCode(@Param("bagCode") String bagCode);

    /** 本站待回收：申报归还到本站且处于回收在途的订单（A39）。 */
    @Select("SELECT o.order_no, o.bag_code, o.order_type, o.return_declared_at, u.phone AS user_phone "
            + "FROM bag_order o JOIN sys_user u ON u.id = o.user_id "
            + "WHERE o.return_station_id = #{stationId} AND o.status = 'RETURNING' "
            + "ORDER BY o.return_declared_at")
    List<PendingRecycleRow> findPending(@Param("stationId") Long stationId);
}
