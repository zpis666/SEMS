package com.sems.integration;

import com.sems.security.Role;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.web.client.TestRestTemplate;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.jdbc.core.JdbcTemplate;

import java.util.Map;
import java.util.UUID;

import static com.sems.integration.ApiSupport.code;
import static com.sems.integration.ApiSupport.data;
import static org.assertj.core.api.Assertions.assertThat;

/**
 * 取袋守卫：额度 C-01 满 → 4004 且 Redis 预扣已补偿；同幂等键回放；他人订单 2002；站点停用 4009；袋非 IDLE 4001。
 */
class BorrowGuardsIT extends AbstractIT {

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
    void holdingLimitReturns4004AndCompensatesRedisStock() {
        long station = data.station("ENABLED");
        String userToken = data.token(api, data.account(Role.USER, null));
        // 先建 5 只空闲袋：Redis 首次重建即为 5，4 次预扣后余 1，超额那次预扣成功、事务 4004、补偿回 2
        String[] bags = new String[5];
        for (int i = 0; i < bags.length; i++) {
            bags[i] = data.bag(station, "IDLE");
        }
        for (int i = 0; i < 3; i++) {
            assertThat(code(api.post("/api/v1/orders", data.borrowBody(bags[i], "PICKUP"), userToken))).isZero();
        }
        Map<String, Object> over = api.post("/api/v1/orders", data.borrowBody(bags[3], "PICKUP"), userToken);
        assertThat(code(over)).isEqualTo(4004);
        // 5 只空闲 − 3 只在持 = 2；Redis 预扣失败的那次已补偿，与 DB 一致
        assertThat(redis.opsForValue().get("sems:stock:" + station)).isEqualTo(String.valueOf(data.idleCount(station)));
    }

    @Test
    void sameClientRequestIdReplaysSameOrder() {
        long station = data.station("ENABLED");
        String bag = data.bag(station, "IDLE");
        String userToken = data.token(api, data.account(Role.USER, null));
        Map<String, Object> body = Map.of("bagCode", bag, "orderType", "PICKUP",
                "clientRequestId", UUID.randomUUID().toString());

        String first = OrderTestData.orderNoOf(api.post("/api/v1/orders", body, userToken));
        Map<String, Object> replay = api.post("/api/v1/orders", body, userToken);
        assertThat(code(replay)).isZero();
        assertThat(OrderTestData.orderNoOf(replay)).isEqualTo(first);
    }

    @Test
    void cancelOthersOrderReturns2002() {
        long station = data.station("ENABLED");
        String owner = data.token(api, data.account(Role.USER, null));
        String stranger = data.token(api, data.account(Role.USER, null));
        String orderNo = OrderTestData.borrowedOrderNo(api, data, data.bag(station, "IDLE"), owner);

        assertThat(code(api.post("/api/v1/orders/" + orderNo + "/cancel", null, stranger))).isEqualTo(2002);
        assertThat(data.orderStatus(orderNo)).isEqualTo("PENDING_USE");
    }

    @Test
    void disabledStationReturns4009() {
        long station = data.station("DISABLED");
        String bag = data.bag(station, "IDLE");
        String userToken = data.token(api, data.account(Role.USER, null));

        assertThat(code(api.post("/api/v1/orders", data.borrowBody(bag, "PICKUP"), userToken))).isEqualTo(4009);
        assertThat(data.bagStatus(bag)).isEqualTo("IDLE");
    }

    @Test
    void nonIdleBagReturns4001() {
        long station = data.station("ENABLED");
        String bag = data.bag(station, "REPAIRING");
        OrderTestData.Account user = data.account(Role.USER, null);
        String userToken = data.token(api, user);

        assertThat(code(api.post("/api/v1/orders", data.borrowBody(bag, "PICKUP"), userToken))).isEqualTo(4001);
        // 安全事件 4001 必须审计，result 固定 DENIED；审计异步落库，轮询至多 5 秒
        long deadline = System.currentTimeMillis() + 5_000;
        Integer denied = 0;
        while (denied == 0 && System.currentTimeMillis() < deadline) {
            denied = jdbc.queryForObject("SELECT COUNT(*) FROM audit_log WHERE user_id = ? AND result = 'DENIED' "
                    + "AND error_code = 4001", Integer.class, user.id());
            if (denied == 0) {
                sleepBriefly();
            }
        }
        assertThat(denied).isPositive();
    }

    private static void sleepBriefly() {
        try {
            Thread.sleep(100);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
        }
    }
}
