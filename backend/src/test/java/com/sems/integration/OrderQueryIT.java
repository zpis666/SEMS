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

/**
 * 订单查询：每个筛选字段至少一条断言；站管只见本站相关；逾期扫描后 overdue 可查。
 * A34 我的订单的每个筛选参数各一条独立用例，且永不返回他人订单。
 */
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

    @Test
    void mineFilterByOrderNoReturnsOnlyThatOrder() {
        MineFixture f = mineFixture();
        assertThat(ids(api.get("/api/v1/orders/mine?orderNo=" + f.orderA(), f.tokenU()))).containsExactly(f.orderA());
    }

    @Test
    void mineFilterByBagCodeReturnsOnlyThatBag() {
        MineFixture f = mineFixture();
        assertThat(ids(api.get("/api/v1/orders/mine?bagCode=" + f.bagB(), f.tokenU()))).containsExactly(f.orderB());
    }

    @Test
    void mineFilterByStatusReturnsOnlyMatchingOrders() {
        MineFixture f = mineFixture();
        assertThat(code(api.post("/api/v1/orders/" + f.orderA() + "/cancel", null, f.tokenU()))).isZero();
        assertThat(ids(api.get("/api/v1/orders/mine?status=CANCELLED", f.tokenU()))).containsExactly(f.orderA());
        assertThat(ids(api.get("/api/v1/orders/mine?status=PENDING_USE", f.tokenU()))).containsExactly(f.orderB());
    }

    @Test
    void mineFilterByOrderTypeReturnsOnlyMatchingOrders() {
        MineFixture f = mineFixture();
        assertThat(ids(api.get("/api/v1/orders/mine?orderType=SEND", f.tokenU()))).containsExactly(f.orderB());
        assertThat(ids(api.get("/api/v1/orders/mine?orderType=PICKUP", f.tokenU()))).containsExactly(f.orderA());
    }

    @Test
    void mineFilterByOverdueReturnsOnlyFlaggedOrders() {
        MineFixture f = mineFixture();
        jdbc.update("UPDATE bag_order SET borrowed_at = DATE_SUB(NOW(3), INTERVAL 8 DAY) WHERE order_no = ?", f.orderA());
        overdueScanJob.scan();
        assertThat(ids(api.get("/api/v1/orders/mine?overdue=true", f.tokenU()))).containsExactly(f.orderA());
        assertThat(ids(api.get("/api/v1/orders/mine?overdue=false", f.tokenU()))).containsExactly(f.orderB());
    }

    @Test
    void mineFilterByBeginTimeExcludesEarlierOrders() {
        MineFixture f = mineFixture();
        jdbc.update("UPDATE bag_order SET borrowed_at = DATE_SUB(NOW(3), INTERVAL 3 DAY) WHERE order_no = ?", f.orderA());
        String since = LocalDateTime.now().minusHours(1).format(DateTimeFormatter.ISO_LOCAL_DATE_TIME);
        assertThat(ids(api.get("/api/v1/orders/mine?beginTime=" + since, f.tokenU()))).containsExactly(f.orderB());
    }

    @Test
    void mineFilterByEndTimeExcludesLaterOrders() {
        MineFixture f = mineFixture();
        jdbc.update("UPDATE bag_order SET borrowed_at = DATE_SUB(NOW(3), INTERVAL 3 DAY) WHERE order_no = ?", f.orderA());
        String until = LocalDateTime.now().minusDays(1).format(DateTimeFormatter.ISO_LOCAL_DATE_TIME);
        assertThat(ids(api.get("/api/v1/orders/mine?endTime=" + until, f.tokenU()))).containsExactly(f.orderA());
    }

    /** 站点筛选匹配借、还、回收站点之一：orderA 的还件站点改为 B 后，B 站点同时命中 orderA 与 orderB。 */
    @Test
    void mineFilterByStationIdMatchesBorrowOrReturnStation() {
        MineFixture f = mineFixture();
        jdbc.update("UPDATE bag_order SET return_station_id = ? WHERE order_no = ?", f.stationB(), f.orderA());
        assertThat(ids(api.get("/api/v1/orders/mine?stationId=" + f.stationB(), f.tokenU())))
                .containsExactlyInAnyOrder(f.orderA(), f.orderB());
        assertThat(ids(api.get("/api/v1/orders/mine?stationId=" + f.stationA(), f.tokenU())))
                .containsExactly(f.orderA());
    }

    @Test
    void mineNeverReturnsOtherUsersOrdersEvenWhenFilterMatches() {
        MineFixture f = mineFixture();
        assertThat(ids(api.get("/api/v1/orders/mine?orderNo=" + f.orderO(), f.tokenU()))).isEmpty();
        assertThat(ids(api.get("/api/v1/orders/mine?orderType=PICKUP&stationId=" + f.stationA(), f.tokenU())))
                .containsExactly(f.orderA());
        assertThat(ids(api.get("/api/v1/orders/mine?orderType=PICKUP&stationId=" + f.stationA(), f.tokenO())))
                .containsExactly(f.orderO());
    }

    /** 用户 U 在 A 站取 PICKUP 袋（orderA）、在 B 站取 SEND 袋（orderB）；他人 O 在 A 站取 PICKUP 袋（orderO）。 */
    private MineFixture mineFixture() {
        long stationA = data.station("ENABLED");
        long stationB = data.station("ENABLED");
        String tokenU = data.token(api, data.account(Role.USER, null));
        String tokenO = data.token(api, data.account(Role.USER, null));
        // 同一站点的袋先全部建好再取袋：库存闸门首次取袋时按数据库空闲数重建，之后直接写库新增的袋闸门看不到（4003）
        String bagA = data.bag(stationA, "IDLE");
        String bagO = data.bag(stationA, "IDLE");
        String bagB = data.bag(stationB, "IDLE");
        String orderA = OrderTestData.borrowedOrderNo(api, data, bagA, tokenU);
        String orderB = OrderTestData.orderNoOf(api.post("/api/v1/orders", data.borrowBody(bagB, "SEND"), tokenU));
        String orderO = OrderTestData.borrowedOrderNo(api, data, bagO, tokenO);
        assertThat(orderA).as("U 的 PICKUP 订单").isNotNull();
        assertThat(orderB).as("U 的 SEND 订单").isNotNull();
        assertThat(orderO).as("他人 O 的 PICKUP 订单").isNotNull();
        return new MineFixture(tokenU, tokenO, bagB, orderA, orderB, orderO, stationA, stationB);
    }

    private record MineFixture(String tokenU, String tokenO, String bagB, String orderA, String orderB,
                               String orderO, long stationA, long stationB) {
    }

    @SuppressWarnings("unchecked")
    private static List<String> ids(Map<String, Object> body) {
        Map<String, Object> data = data(body);
        List<Map<String, Object>> records = (List<Map<String, Object>>) data.get("records");
        return records.stream().map(r -> (String) r.get("orderNo")).toList();
    }
}
