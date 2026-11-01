package com.sems.integration;

import com.sems.security.Role;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.web.client.TestRestTemplate;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.jdbc.core.JdbcTemplate;

import java.util.List;
import java.util.Map;

import static com.sems.integration.ApiSupport.code;
import static com.sems.integration.ApiSupport.data;
import static org.assertj.core.api.Assertions.assertThat;

/** 寄件主链：运单号重复（4007）、收件人手机号库中仅为掩码、IN_USE 直投回收（T06）。 */
class SendFlowIT extends AbstractIT {

    private static final String PHONE = "13812341234";

    @Autowired
    private TestRestTemplate rest;

    @Autowired
    private StringRedisTemplate redis;

    @Autowired
    private JdbcTemplate jdbc;

    private ApiSupport api;
    private OrderTestData data;

    @BeforeEach
    void setUp() {
        api = new ApiSupport(rest, redis);
        api.flushRedis();
        data = new OrderTestData(jdbc);
    }

    @Test
    void sendFlowRejectsDuplicateTrackingAndStoresMaskedPhone() {
        long station = data.station("ENABLED");
        String first = data.bag(station, "IDLE");
        String second = data.bag(station, "IDLE");
        String tokenA = data.token(api, data.account(Role.USER, null));
        String tokenB = data.token(api, data.account(Role.USER, null));
        String adminToken = data.token(api, data.account(Role.STATION_ADMIN, station));

        String orderA = OrderTestData.orderNoOf(api.post("/api/v1/orders", data.borrowBody(first, "SEND"), tokenA));
        Map<String, Object> startA = api.post("/api/v1/orders/" + orderA + "/start", sendBody("SF1234567890"), tokenA);
        assertThat(code(startA)).isZero();

        String orderB = OrderTestData.orderNoOf(api.post("/api/v1/orders", data.borrowBody(second, "SEND"), tokenB));
        Map<String, Object> startB = api.post("/api/v1/orders/" + orderB + "/start", sendBody("SF1234567890"), tokenB);
        assertThat(code(startB)).isEqualTo(4007);
        assertThat(data.orderStatus(orderB)).isEqualTo("PENDING_USE");

        // 收件人手机号入库前已掩码，明文不落库
        assertThat(data.countWhere("SELECT COUNT(*) FROM bag_order WHERE order_no = ? AND recipient_phone_mask = '138****1234'",
                orderA)).isEqualTo(1);
        assertThat(data.countWhere("SELECT COUNT(*) FROM bag_order WHERE recipient_phone_mask = ?", PHONE)).isZero();

        // 寄件直接回收：IN_USE 走 T06
        Map<String, Object> recycle = api.post("/api/v1/recycles", Map.of("bagCodes", List.of(first)), adminToken);
        assertThat(code(recycle)).isZero();
        assertThat(data(recycle).get("success")).isEqualTo(1);
        assertThat(data.orderStatus(orderA)).isEqualTo("FINISHED");
    }

    private static Map<String, Object> sendBody(String trackingNo) {
        return Map.of("expressCompany", "SF", "trackingNo", trackingNo,
                "recipientName", "张三", "recipientPhone", PHONE);
    }
}
