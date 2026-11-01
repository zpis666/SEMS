package com.sems.module.order.entity;

import com.baomidou.mybatisplus.annotation.IdType;
import com.baomidou.mybatisplus.annotation.TableId;
import com.baomidou.mybatisplus.annotation.TableName;
import lombok.Data;

import java.time.LocalDateTime;

/**
 * 快递订单（表 bag_order）。不映射虚拟生成列 gen_holding_bag_id。
 * 订单状态只在袋转移中联动修改（基线 4.2）。
 */
@Data
@TableName("bag_order")
public class BagOrder {

    @TableId(type = IdType.AUTO)
    private Long id;
    private String orderNo;
    private String clientRequestId;
    private String orderType;
    private Long userId;
    private Long bagId;
    private String bagCode;
    private Long borrowStationId;
    private Long returnStationId;
    private Long recycleStationId;
    private String status;
    private String pickupCodes;
    private Integer parcelCount;
    private String expressCompany;
    private String trackingNo;
    private String recipientName;
    private String recipientPhoneMask;
    private Boolean overdueFlag;
    private String lostReason;
    private LocalDateTime borrowedAt;
    private LocalDateTime startedAt;
    private LocalDateTime returnDeclaredAt;
    private LocalDateTime finishedAt;
    private LocalDateTime cancelledAt;
    private LocalDateTime lostAt;
    private Integer version;
    private LocalDateTime createdAt;
    private LocalDateTime updatedAt;
}
