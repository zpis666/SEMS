package com.sems.module.disinfect.mapper;

import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import com.sems.module.disinfect.entity.DisinfectRecord;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;

@Mapper
public interface DisinfectRecordMapper extends BaseMapper<DisinfectRecord> {

    /** 当日最大批次号，供 SerialNoGenerator 初始化计数。 */
    @Select("SELECT MAX(batch_no) FROM disinfect_record WHERE batch_no LIKE CONCAT(#{prefix}, '%')")
    String selectMaxBatchNo(@Param("prefix") String prefix);
}
