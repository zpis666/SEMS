package com.sems.integration;

import com.sems.module.order.job.OverdueScanJob;
import com.sems.security.Role;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.web.client.TestRestTemplate;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.jdbc.core.JdbcTemplate;

import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.List;
import java.util.Map;

import static com.sems.integration.ApiSupport.code;
import static com.sems.integration.ApiSupport.data;
import static org.assertj.core.api.Assertions.assertThat;

/** 订单查询：每个筛选字段至少一条断言；站管只见本站相关；逾期扫描后 overdue 可查。 */
class OrderQueryIT extends AbstractIT {

    @Autowired
    private TestRestTemplate rest;

    @Autowired
    private StringRedisTemplate redis;

    @Autowired
    private JdbcTemplate jdbc;

    @Autowired
    private OverdueScanJob overdueScanJob;

    private ApiSupport api;
    private OrderTestData data;

    @BeforeEach
    void setUp() {
        api = new ApiSupport(rest, redis);
        api.flushRedis();
        data = new OrderTestData(jdbc);
    }

    @Test
    void everyFilterNarrowsResultsAndStationScopeIsForced() {
        long stationA = data.station("ENABLED");
        long stationB = data.station("ENABLED");
        long stranger = data.station("ENABLED");
        String bagA = data.bag(stationA, "IDLE");
        String bagB = data.bag(stationB, "IDLE");
        String tokenA = data.token(api, data.account(Role.USER, null));
        String tokenB = data.token(api, data.account(Role.USER, null));
        String platform = data.token(api, data.account(Role.PLATFORM_ADMIN, null));
        String adminA = data.token(api, data.account(Role.STATION_ADMIN, stationA));
        String adminStranger = data.token(api, data.account(Role.STATION_ADMIN, stranger));

        String orderA = OrderTestData.borrowedOrderNo(api, data, bagA, tokenA);
        String orderB = OrderTestData.borrowedOrderNo(api, data, bagB, tokenB);
        assertThat(code(api.post("/api/v1/orders/" + orderB + "/cancel", null, tokenB))).isZero();

        assertThat(ids(api.get("/api/v1/orders?orderNo=" + orderA, platform))).containsExactly(orderA);
        assertThat(ids(api.get("/api/v1/orders?bagCode=" + bagB, platform))).containsExactly(orderB);
        assertThat(ids(api.get("/api/v1/orders?status=CANCELLED&stationId=" + stationB, platform)))
                .containsExactly(orderB);
        assertThat(ids(api.get("/api/v1/orders?orderType=SEND&stationId=" + stationA, platform))).isEmpty();
        assertThat(ids(api.get("/api/v1/orders?stationId=" + stationA, platform))).contains(orderA).doesNotContain(orderB);

        String windowStart = LocalDateTime.now().minusHours(1).format(DateTimeFormatter.ISO_LOCAL_DATE_TIME);
        assertThat(ids(api.get("/api/v1/orders?beginTime=" + windowStart + "&orderNo=" + orderA, platform)))
                .containsExactly(orderA);
        assertThat(ids(api.get("/api/v1/orders?endTime=2000-01-01T00:00:00&orderNo=" + orderA, platform))).isEmpty();

        // 逾期：借出超过 C-02 的订单经扫描后 overdue=true 可查
        jdbc.update("UPDATE bag_order SET borrowed_at = DATE_SUB(NOW(3), INTERVAL 8 DAY) WHERE order_no = ?", orderA);
        overdueScanJob.scan();
        assertThat(ids(api.get("/api/v1/orders?overdue=true&orderNo=" + orderA, platform))).containsExactly(orderA);

        // 站管强制本站相关：A 站管看得到 orderA，看不到 orderB；无关站管什么都看不到
        assertThat(ids(api.get("/api/v1/orders?stationId=" + stationB, adminA))).doesNotContain(orderB);
        assertThat(ids(api.get("/api/v1/orders", adminA))).contains(orderA).doesNotContain(orderB);
        assertThat(ids(api.get("/api/v1/orders", adminStranger))).isEmpty();
    }

    @SuppressWarnings("unchecked")
    private static List<String> ids(Map<String, Object> body) {
        Map<String, Object> data = data(body);
        List<Map<String, Object>> records = (List<Map<String, Object>>) data.get("records");
        return records.stream().map(r -> (String) r.get("orderNo")).toList();
    }
}
