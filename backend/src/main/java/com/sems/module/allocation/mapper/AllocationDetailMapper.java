package com.sems.module.allocation.mapper;

import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import com.sems.module.allocation.entity.AllocationDetail;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;
import org.apache.ibatis.annotations.Update;

@Mapper
public interface AllocationDetailMapper extends BaseMapper<AllocationDetail> {

    /** T15：SHIPPED → RECEIVED，0 行表示明细已不在途。 */
    @Update("""
            UPDATE allocation_detail
            SET status = 'RECEIVED', received_at = NOW(3), received_by = #{userId}
            WHERE allocation_id = #{allocationId} AND bag_id = #{bagId} AND status = 'SHIPPED'
            """)
    int markReceived(@Param("allocationId") Long allocationId, @Param("bagId") Long bagId,
                     @Param("userId") Long userId);

    /** T17：SHIPPED → LOST。 */
    @Update("""
            UPDATE allocation_detail
            SET status = 'LOST'
            WHERE allocation_id = #{allocationId} AND bag_id = #{bagId} AND status = 'SHIPPED'
            """)
    int markLost(@Param("allocationId") Long allocationId, @Param("bagId") Long bagId);

    /** 收尾判定用：锁定读取仍在途的明细数（读最新已提交数据）。 */
    @Select("SELECT COUNT(*) FROM allocation_detail WHERE allocation_id = #{allocationId} AND status = 'SHIPPED' FOR UPDATE")
    int countShippedForUpdate(@Param("allocationId") Long allocationId);
}
