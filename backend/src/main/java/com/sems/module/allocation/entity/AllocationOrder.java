package com.sems.module.allocation.entity;

import com.baomidou.mybatisplus.annotation.IdType;
import com.baomidou.mybatisplus.annotation.TableId;
import com.baomidou.mybatisplus.annotation.TableName;
import lombok.Data;

import java.time.LocalDateTime;

/** 站间调拨单（表 allocation_order）。 */
@Data
@TableName("allocation_order")
public class AllocationOrder {

    @TableId(type = IdType.AUTO)
    private Long id;
    private String allocationNo;
    private Long fromStationId;
    private Long toStationId;
    private Integer plannedCount;
    private Integer shippedCount;
    private Integer receivedCount;
    private String status;
    private Boolean dispatchFinished;
    private Long createdBy;
    private LocalDateTime dispatchedAt;
    private LocalDateTime completedAt;
    private String remark;
    private Integer version;
    private LocalDateTime createdAt;
    private LocalDateTime updatedAt;
}
