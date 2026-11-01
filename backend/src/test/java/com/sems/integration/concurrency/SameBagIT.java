package com.sems.integration.concurrency;

import com.sems.integration.chain.P4bIT;
import com.sems.security.Role;
import com.sems.statemachine.BagStatus;
import org.junit.jupiter.api.Test;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static com.sems.integration.chain.ChainFixture.code;
import static org.assertj.core.api.Assertions.assertThat;

/**
 * 同一只袋 50 人并发申领（基线 12 章）：恰 1 人成功，其余为 4001/4002/4003；DB 与 Redis 一致。
 * Redis 库存预置为 DB 的空闲数（1），因此首个通过闸门者即成功，其余在闸门或条件更新处失败。
 */
class SameBagIT extends P4bIT {

    @Test
    void onlyOneOfFiftyConcurrentClaimantsGetsTheBag() throws Exception {
        long station = f.station("ENABLED");
        String bag = f.bag(station, BagStatus.IDLE);
        redis.opsForValue().set(stockKey(station), "1");

        List<String> tokens = new ArrayList<>();
        for (int i = 0; i < 50; i++) {
            tokens.add(f.token(f.user(Role.USER, null)));
        }

        List<Integer> codes = Concurrency.runConcurrently(50, i -> {
            Map<String, Object> body = Map.of("bagCode", bag, "orderType", "PICKUP",
                    "clientRequestId", UUID.randomUUID().toString());
            return code(f.post("/api/v1/orders", body, tokens.get(i)));
        });

        assertThat(codes.stream().filter(c -> c == 0).count()).as("成功数").isEqualTo(1);
        assertThat(codes.stream().filter(c -> c != 0)).allSatisfy(c -> assertThat(c).isIn(4001, 4002, 4003));
        assertThat(f.status(bag)).isEqualTo("DELIVERING");
        assertThat(f.count("SELECT COUNT(*) FROM bag_order WHERE bag_id = (SELECT id FROM bag WHERE bag_code = ?)",
                bag)).isEqualTo(1);
        assertThat(f.idleCount(station)).isZero();
        assertThat(redisStock(station)).isEqualTo("0");
    }
}
