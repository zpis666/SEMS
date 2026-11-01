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

/** 取件主链：取袋 → 启用登记 → 申报归还 → 站管回收（T06）→ 订单 FINISHED、use_count+1、时间线 4 条。 */
class PickupFlowIT extends AbstractIT {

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
    void pickupFlowFromBorrowToRecycleFinishesOrder() {
        long station = data.station("ENABLED");
        String bag = data.bag(station, "IDLE");
        String userToken = data.token(api, data.account(Role.USER, null));
        String adminToken = data.token(api, data.account(Role.STATION_ADMIN, station));

        Map<String, Object> borrow = api.post("/api/v1/orders", data.borrowBody(bag, "PICKUP"), userToken);
        assertThat(code(borrow)).isZero();
        String orderNo = OrderTestData.orderNoOf(borrow);
        assertThat(data.bagStatus(bag)).isEqualTo("DELIVERING");

        assertThat(code(api.post("/api/v1/orders/" + orderNo + "/start",
                Map.of("pickupCodes", "A1,B2", "parcelCount", 2), userToken))).isZero();
        assertThat(code(api.post("/api/v1/orders/" + orderNo + "/return",
                Map.of("returnStationId", station), userToken))).isZero();

        Map<String, Object> recycle = api.post("/api/v1/recycles", Map.of("bagCodes", List.of(bag)), adminToken);
        assertThat(code(recycle)).isZero();
        assertThat(data(recycle).get("success")).isEqualTo(1);

        Map<String, Object> detail = data(api.get("/api/v1/orders/" + orderNo, userToken));
        assertThat(((Map<?, ?>) detail.get("order")).get("status")).isEqualTo("FINISHED");
        assertThat((List<?>) detail.get("timeline")).hasSize(4);
        assertThat(data.bagStatus(bag)).isEqualTo("RECYCLING");
        assertThat(data.useCount(bag)).isEqualTo(1);
    }
}
