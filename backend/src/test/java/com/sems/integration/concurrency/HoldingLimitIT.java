package com.sems.integration.concurrency;

import com.sems.integration.chain.P4bIT;
import com.sems.security.Role;
import com.sems.statemachine.BagStatus;
import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.Map;
import java.util.UUID;

import static com.sems.integration.chain.ChainFixture.code;
import static org.assertj.core.api.Assertions.assertThat;

/**
 * C-01 在持上限（基线 4.5 第 4a 步）：同一用户并发 10 次申领 10 只不同的空闲袋，成功数恰为 3，其余 4004。
 * 4004 发生在闸门预扣之后，须同步补偿；补偿后 Redis 库存与 DB 空闲数一致（10 - 3 = 7）。
 */
class HoldingLimitIT extends P4bIT {

    private static final int MAX_HOLDING = 3;

    @Test
    void sameUserCannotHoldMoreThanMaxHoldingUnderConcurrency() throws Exception {
        long station = f.station("ENABLED");
        List<String> bags = new java.util.ArrayList<>();
        for (int i = 0; i < 10; i++) {
            bags.add(f.bag(station, BagStatus.IDLE));
        }
        redis.opsForValue().set(stockKey(station), "10");
        long user = f.user(Role.USER, null);
        String token = f.token(user);

        List<Integer> codes = Concurrency.runConcurrently(10, i -> {
            Map<String, Object> body = Map.of("bagCode", bags.get(i), "orderType", "PICKUP",
                    "clientRequestId", UUID.randomUUID().toString());
            return code(f.post("/api/v1/orders", body, token));
        });

        assertThat(codes.stream().filter(c -> c == 0).count()).as("成功数").isEqualTo(MAX_HOLDING);
        assertThat(codes.stream().filter(c -> c != 0)).allSatisfy(c -> assertThat(c).isEqualTo(4004));
        assertThat(f.count("SELECT COUNT(*) FROM bag_order WHERE user_id = ? AND status = 'PENDING_USE'", user))
                .isEqualTo(MAX_HOLDING);
        assertThat(f.idleCount(station)).isEqualTo(10 - MAX_HOLDING);
        assertThat(redisStock(station)).as("补偿后 Redis 与 DB 一致").isEqualTo(String.valueOf(10 - MAX_HOLDING));
    }
}
