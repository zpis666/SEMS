package com.sems.module.inventory.mapper;

import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import com.sems.module.inventory.entity.InventoryCheck;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;

@Mapper
public interface InventoryCheckMapper extends BaseMapper<InventoryCheck> {

    /** 当日最大盘点单号，供 SerialNoGenerator 初始化计数。 */
    @Select("SELECT MAX(check_no) FROM inventory_check WHERE check_no LIKE CONCAT(#{prefix}, '%')")
    String selectMaxCheckNo(@Param("prefix") String prefix);
}
