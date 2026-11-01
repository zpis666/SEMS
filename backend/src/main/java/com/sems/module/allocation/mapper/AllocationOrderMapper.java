package com.sems.module.allocation.mapper;

import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import com.sems.module.allocation.entity.AllocationOrder;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;
import org.apache.ibatis.annotations.Update;

@Mapper
public interface AllocationOrderMapper extends BaseMapper<AllocationOrder> {

    /** 当日最大调拨单号，供 SerialNoGenerator 初始化计数。 */
    @Select("SELECT MAX(allocation_no) FROM allocation_order WHERE allocation_no LIKE CONCAT(#{prefix}, '%')")
    String selectMaxAllocationNo(@Param("prefix") String prefix);

    /** 收尾判定前锁单据行，串行化同一单的并发核收、遗失确认（SDS 5.3.5）。 */
    @Select("SELECT * FROM allocation_order WHERE id = #{id} FOR UPDATE")
    AllocationOrder selectByIdForUpdate(@Param("id") Long id);

    /** T14：条件更新保证"本单已出库数 < 计划数"（ADR-03）；0 行即已满或已点出库完成。 */
    @Update("""
            UPDATE allocation_order
            SET shipped_count = shipped_count + 1,
                status = 'IN_TRANSIT',
                dispatched_at = IFNULL(dispatched_at, NOW(3)),
                version = version + 1
            WHERE id = #{id}
              AND status IN ('CREATED', 'IN_TRANSIT')
              AND dispatch_finished = 0
              AND shipped_count < planned_count
            """)
    int incrementShipped(@Param("id") Long id);

    /** 源站点"出库完成"：至少出库一只（否则应走取消，4008）。 */
    @Update("""
            UPDATE allocation_order
            SET dispatch_finished = 1, version = version + 1
            WHERE id = #{id}
              AND status = 'IN_TRANSIT'
              AND dispatch_finished = 0
              AND shipped_count >= 1
            """)
    int markDispatchFinished(@Param("id") Long id);

    @Update("UPDATE allocation_order SET received_count = received_count + 1, version = version + 1 WHERE id = #{id}")
    int incrementReceived(@Param("id") Long id);

    @Update("""
            UPDATE allocation_order
            SET status = 'COMPLETED', completed_at = NOW(3), version = version + 1
            WHERE id = #{id} AND status = 'IN_TRANSIT' AND dispatch_finished = 1
            """)
    int markCompleted(@Param("id") Long id);

    @Update("""
            UPDATE allocation_order
            SET status = 'CANCELLED', version = version + 1
            WHERE id = #{id} AND status = 'CREATED' AND shipped_count = 0
            """)
    int cancel(@Param("id") Long id);
}
