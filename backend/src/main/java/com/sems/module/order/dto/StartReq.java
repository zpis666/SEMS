package com.sems.module.order.dto;

/**
 * 启用登记请求（A32）。按订单类型取舍字段，必填与格式校验在 T04 守卫中做（基线 4.4，失败 3001）。
 * recipientPhone 只用于转为掩码，明文不入库、不进审计（MaskUtils 脱敏参数）。
 */
public record StartReq(
        String pickupCodes,
        Integer parcelCount,
        String expressCompany,
        String trackingNo,
        String recipientName,
        String recipientPhone) {
}
