package com.sems.module.disinfect.entity;

import com.baomidou.mybatisplus.annotation.IdType;
import com.baomidou.mybatisplus.annotation.TableId;
import com.baomidou.mybatisplus.annotation.TableName;
import lombok.Data;

import java.time.LocalDateTime;

/** 消毒记录（表 disinfect_record，逐袋一行）。 */
@Data
@TableName("disinfect_record")
public class DisinfectRecord {

    @TableId(type = IdType.AUTO)
    private Long id;
    private String batchNo;
    private Long stationId;
    private Long bagId;
    private String bagCode;
    private String method;
    private String result;
    private String defectDesc;
    private Long operatorId;
    private LocalDateTime disinfectedAt;
    private LocalDateTime createdAt;
    private LocalDateTime updatedAt;
}
