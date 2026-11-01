package com.sems.statemachine;

import com.baomidou.mybatisplus.annotation.IdType;
import com.baomidou.mybatisplus.annotation.TableId;
import com.baomidou.mybatisplus.annotation.TableName;
import lombok.Data;

import java.time.LocalDateTime;

/** 袋流转日志（表 bag_transfer_log，只插入）。 */
@Data
@TableName("bag_transfer_log")
public class BagTransferLog {

    @TableId(type = IdType.AUTO)
    private Long id;
    private Long bagId;
    private String bagCode;
    private BagStatus fromStatus;
    private BagStatus toStatus;
    private BagEvent event;
    private StockDirection stockDirection;
    private Long stationId;
    private Long operatorId;
    private String operatorRole;
    private String refType;
    private String refNo;
    private String remark;
    private LocalDateTime createdAt;
    private LocalDateTime updatedAt;
}
