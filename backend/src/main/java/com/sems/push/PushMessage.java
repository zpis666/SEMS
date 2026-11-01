package com.sems.push;

import java.util.Map;

/**
 * 一条推送（基线 6.1）。channel 为主投递频道；STOCK_CHANGED 另须投递到 platform，
 * 且 available 在发送时由 DB 计算（PushService 处理）。
 */
public record PushMessage(String channel, String type, Map<String, Object> data) {

    public static final String PLATFORM_CHANNEL = "platform";

    public static final String ORDER_CHANGED = "ORDER_CHANGED";
    public static final String STOCK_CHANGED = "STOCK_CHANGED";
    public static final String TODO_CHANGED = "TODO_CHANGED";
    public static final String DASHBOARD_CHANGED = "DASHBOARD_CHANGED";

    public static String userChannel(long userId) {
        return "user:" + userId;
    }

    public static String stationChannel(long stationId) {
        return "station:" + stationId;
    }

    public static PushMessage orderChanged(long userId, String orderNo, String status, String bagCode) {
        return new PushMessage(userChannel(userId), ORDER_CHANGED,
                Map.of("orderNo", orderNo, "status", status, "bagCode", bagCode));
    }

    public static PushMessage stockChanged(long stationId) {
        return new PushMessage(stationChannel(stationId), STOCK_CHANGED, Map.of("stationId", stationId));
    }

    public static PushMessage todoChanged(long stationId) {
        return new PushMessage(stationChannel(stationId), TODO_CHANGED, Map.of("stationId", stationId));
    }

    public static PushMessage dashboardChanged() {
        return new PushMessage(PLATFORM_CHANNEL, DASHBOARD_CHANGED, Map.of());
    }
}
