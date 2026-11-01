package com.sems.module.maintenance.entity;

import com.baomidou.mybatisplus.annotation.IdType;
import com.baomidou.mybatisplus.annotation.TableId;
import com.baomidou.mybatisplus.annotation.TableName;
import lombok.Data;

import java.time.LocalDateTime;

/** 维修报废记录（表 maintenance_record）。不映射虚拟生成列 gen_open_bag_id。 */
@Data
@TableName("maintenance_record")
public class MaintenanceRecord {

    @TableId(type = IdType.AUTO)
    private Long id;
    private Long bagId;
    private String bagCode;
    private Long stationId;
    private String type;
    private String description;
    private String status;
    private String result;
    private Long reporterId;
    private Long handlerId;
    private LocalDateTime closedAt;
    private LocalDateTime createdAt;
    private LocalDateTime updatedAt;
}
