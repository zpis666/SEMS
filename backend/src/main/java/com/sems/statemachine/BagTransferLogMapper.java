package com.sems.statemachine;

import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import org.apache.ibatis.annotations.Mapper;

/** 只允许由 statemachine 包写入（ArchitectureTest 约束，P4 补齐）。 */
@Mapper
public interface BagTransferLogMapper extends BaseMapper<BagTransferLog> {
}
