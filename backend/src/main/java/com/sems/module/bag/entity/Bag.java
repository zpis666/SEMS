package com.sems.module.bag.entity;

import com.baomidou.mybatisplus.annotation.IdType;
import com.baomidou.mybatisplus.annotation.TableId;
import com.baomidou.mybatisplus.annotation.TableName;
import com.sems.statemachine.BagStatus;
import lombok.Data;

import java.time.LocalDateTime;

/**
 * 快递袋档案（表 bag）。只允许 BagStateMachine 修改 status、station_id、use_count、version（ArchitectureTest 约束）。
 */
@Data
@TableName("bag")
public class Bag {

    @TableId(type = IdType.AUTO)
    private Long id;
    private String bagCode;
    private String spec;
    private Long stationId;
    private BagStatus status;
    private Integer useCount;
    private Integer maxUseCount;
    private Integer version;
    private String batchNo;
    private LocalDateTime createdAt;
    private LocalDateTime updatedAt;
}
