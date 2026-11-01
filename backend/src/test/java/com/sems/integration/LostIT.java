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
import static org.assertj.core.api.Assertions.assertThat;

/** 确认遗失（T16，C-04 时限）与回收找回（T08，"已找回" 仅追加一次）。 */
class LostIT extends AbstractIT {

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
    void confirmLostNeedsFourteenDaysThenFoundAppendsNoteOnce() {
        long station = data.station("ENABLED");
        String bag = data.bag(station, "IDLE");
        String userToken = data.token(api, data.account(Role.USER, null));
        String platformToken = data.token(api, data.account(Role.PLATFORM_ADMIN, null));
        String adminToken = data.token(api, data.account(Role.STATION_ADMIN, station));
        String orderNo = OrderTestData.borrowedOrderNo(api, data, bag, userToken);

        jdbc.update("UPDATE bag_order SET borrowed_at = DATE_SUB(NOW(3), INTERVAL 13 DAY) WHERE order_no = ?", orderNo);
        assertThat(code(api.post("/api/v1/orders/" + orderNo + "/lost", Map.of("reason", "未归还"), platformToken)))
                .isEqualTo(4010);

        jdbc.update("UPDATE bag_order SET borrowed_at = DATE_SUB(NOW(3), INTERVAL 15 DAY) WHERE order_no = ?", orderNo);
        assertThat(code(api.post("/api/v1/orders/" + orderNo + "/lost", Map.of("reason", "未归还"), platformToken)))
                .isZero();
        assertThat(data.orderStatus(orderNo)).isEqualTo("LOST");
        assertThat(data.bagStatus(bag)).isEqualTo("LOST");

        // 站点扫码找回（T08）：袋 RECYCLING，订单仍 LOST，备注追加一次
        assertThat(code(api.post("/api/v1/recycles", Map.of("bagCodes", List.of(bag)), adminToken))).isZero();
        assertThat(data.bagStatus(bag)).isEqualTo("RECYCLING");
        assertThat(data.orderStatus(orderNo)).isEqualTo("LOST");
        assertThat(lostReason(orderNo)).contains("已找回").endsWith(data.stationName(station));

        // 同一袋再次遗失并找回：备注不重复追加
        jdbc.update("UPDATE bag SET status = 'LOST' WHERE bag_code = ?", bag);
        assertThat(code(api.post("/api/v1/recycles", Map.of("bagCodes", List.of(bag)), adminToken))).isZero();
        assertThat(lostReason(orderNo).split("已找回", -1)).hasSize(2);
    }

    private String lostReason(String orderNo) {
        return jdbc.queryForObject("SELECT lost_reason FROM bag_order WHERE order_no = ?", String.class, orderNo);
    }
}
