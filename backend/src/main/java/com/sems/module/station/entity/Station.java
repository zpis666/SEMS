package com.sems.module.station.entity;

import com.baomidou.mybatisplus.annotation.IdType;
import com.baomidou.mybatisplus.annotation.TableId;
import com.baomidou.mybatisplus.annotation.TableName;
import lombok.Data;

import java.time.LocalDateTime;

/** 共享站点（表 station）。 */
@Data
@TableName("station")
public class Station {

    @TableId(type = IdType.AUTO)
    private Long id;
    private String stationCode;
    private String name;
    private String address;
    private String openHours;
    private Integer warnThreshold;
    private String status;
    private LocalDateTime createdAt;
    private LocalDateTime updatedAt;
}
