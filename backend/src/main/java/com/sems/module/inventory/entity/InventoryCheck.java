package com.sems.module.inventory.entity;

import com.baomidou.mybatisplus.annotation.IdType;
import com.baomidou.mybatisplus.annotation.TableId;
import com.baomidou.mybatisplus.annotation.TableName;
import lombok.Data;

import java.time.LocalDateTime;

/** 库存盘点单（表 inventory_check）。diff_detail 为 JSON 字符串，原样存取。 */
@Data
@TableName("inventory_check")
public class InventoryCheck {

    @TableId(type = IdType.AUTO)
    private Long id;
    private String checkNo;
    private Long stationId;
    private Integer bookCount;
    private Integer actualCount;
    private Integer diffCount;
    private String diffDetail;
    private String remark;
    private Long operatorId;
    private LocalDateTime createdAt;
    private LocalDateTime updatedAt;
}
