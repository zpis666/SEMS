package com.sems.module.allocation.entity;

import com.baomidou.mybatisplus.annotation.IdType;
import com.baomidou.mybatisplus.annotation.TableId;
import com.baomidou.mybatisplus.annotation.TableName;
import lombok.Data;

import java.time.LocalDateTime;

/** 调拨明细（表 allocation_detail）。不映射虚拟生成列 gen_shipped_bag_id。 */
@Data
@TableName("allocation_detail")
public class AllocationDetail {

    @TableId(type = IdType.AUTO)
    private Long id;
    private Long allocationId;
    private Long bagId;
    private String bagCode;
    private String status;
    private LocalDateTime shippedAt;
    private LocalDateTime receivedAt;
    private Long shippedBy;
    private Long receivedBy;
    private LocalDateTime createdAt;
    private LocalDateTime updatedAt;
}
