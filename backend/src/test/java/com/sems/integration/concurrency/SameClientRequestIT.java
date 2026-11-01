package com.sems.integration.concurrency;

import com.sems.integration.chain.P4bIT;
import com.sems.security.Role;
import com.sems.statemachine.BagStatus;
import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.Map;
import java.util.UUID;

import static com.sems.integration.chain.ChainFixture.code;
import static com.sems.integration.chain.ChainFixture.data;
import static org.assertj.core.api.Assertions.assertThat;

/**
 * SDS 12.4 PT-04：同一 clientRequestId 并发提交 5 次（基线 5.2 幂等键）。
 * 只生成 1 个订单，全部返回同一订单号；Redis 库存只扣 1（5 次经闸门，4 次失败补偿）。
 * 站点预置 5 只空闲袋，Redis 与 DB 一致，使 5 次请求都能通过闸门。
 */
class SameClientRequestIT extends P4bIT {

    @Test
    void fiveConcurrentSubmissionsWithSameClientRequestIdCreateOneOrder() throws Exception {
        long station = f.station("ENABLED");
        List<String> bags = List.of(f.bag(station, BagStatus.IDLE), f.bag(station, BagStatus.IDLE),
                f.bag(station, BagStatus.IDLE), f.bag(station, BagStatus.IDLE), f.bag(station, BagStatus.IDLE));
        redis.opsForValue().set(stockKey(station), "5");
        long user = f.user(Role.USER, null);
        String token = f.token(user);
        String clientRequestId = UUID.randomUUID().toString();
        Map<String, Object> body = Map.of("bagCode", bags.get(0), "orderType", "PICKUP",
                "clientRequestId", clientRequestId);

        List<Map<String, Object>> responses = Concurrency.runConcurrently(5,
                i -> f.post("/api/v1/orders", body, token));

        assertThat(responses).allSatisfy(r -> assertThat(code(r)).isZero());
        assertThat(responses.stream().map(r -> (String) data(r).get("orderNo")).distinct().count())
                .as("返回的订单号种类数").isEqualTo(1);
        assertThat(f.count("SELECT COUNT(*) FROM bag_order WHERE client_request_id = ?", clientRequestId))
                .as("订单数").isEqualTo(1);
        assertThat(f.count("SELECT COUNT(*) FROM bag WHERE station_id = ? AND status = 'DELIVERING'", station))
                .as("被领走的袋数").isEqualTo(1);
        assertThat(f.idleCount(station)).isEqualTo(4);
        assertThat(redisStock(station)).as("Redis 库存只扣 1").isEqualTo("4");
    }
}
