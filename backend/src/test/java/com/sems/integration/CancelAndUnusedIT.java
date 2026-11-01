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

/** 撤回（T03）回到原站库存 +1；未使用回收（T07）跨站：站点改为确认站，确认站库存 +1，不计 use_count。 */
class CancelAndUnusedIT extends AbstractIT {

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
    void cancelRestoresBagAndStockAtOriginStation() {
        long station = data.station("ENABLED");
        String bag = data.bag(station, "IDLE");
        String userToken = data.token(api, data.account(Role.USER, null));

        String orderNo = OrderTestData.borrowedOrderNo(api, data, bag, userToken);
        assertThat(data.bagStatus(bag)).isEqualTo("DELIVERING");
        assertThat(data.idleCount(station)).isZero();

        assertThat(code(api.post("/api/v1/orders/" + orderNo + "/cancel", null, userToken))).isZero();
        assertThat(data.bagStatus(bag)).isEqualTo("IDLE");
        assertThat(data.orderStatus(orderNo)).isEqualTo("CANCELLED");
        assertThat(data.idleCount(station)).isEqualTo(1);
        assertThat(redis.opsForValue().get("sems:stock:" + station)).isEqualTo("1");
    }

    @Test
    void unusedRecycleAtOtherStationMovesBagAndDoesNotCountUse() {
        long origin = data.station("ENABLED");
        long confirm = data.station("ENABLED");
        String bag = data.bag(origin, "IDLE");
        String userToken = data.token(api, data.account(Role.USER, null));
        String adminToken = data.token(api, data.account(Role.STATION_ADMIN, confirm));

        String orderNo = OrderTestData.borrowedOrderNo(api, data, bag, userToken);

        Map<String, Object> recycle = api.post("/api/v1/recycles", Map.of("bagCodes", List.of(bag)), adminToken);
        assertThat(code(recycle)).isZero();
        assertThat(data.bagStatus(bag)).isEqualTo("IDLE");
        assertThat(data.bagStation(bag)).isEqualTo(confirm);
        assertThat(data.orderStatus(orderNo)).isEqualTo("CANCELLED");
        assertThat(data.useCount(bag)).isZero();
        assertThat(data.idleCount(confirm)).isEqualTo(1);
    }
}
