package com.sems.integration.concurrency;

import com.sems.integration.chain.ChainFixture;
import com.sems.integration.chain.P4bIT;
import com.sems.security.Role;
import com.sems.stock.StockReconcileJob;
import com.sems.statemachine.BagStatus;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.test.context.TestPropertySource;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static com.sems.integration.chain.ChainFixture.code;
import static org.assertj.core.api.Assertions.assertThat;

/**
 * C-21 / SDS 12.4 PT-01、PT-01b：100 只空闲袋，500 个不同用户同时申领（第 i 个请求申领第 i mod 100 只袋）。
 * 首轮：成功数 ≤ 100，失败只为 4001/4002/4003，DB 与 Redis 一致（PT-01b 为偏高库存，只断言不超发）。
 * 首轮后执行一次对账，再由首轮失败的用户串行申领剩余空闲袋（第二轮）。
 * 两轮累计：成功数恰为 100，IDLE 为 0，Redis 为 0，该站订单数为 100。
 */
@TestPropertySource(properties = {
        "spring.datasource.hikari.maximum-pool-size=40",
        "server.tomcat.threads.max=600",
        "server.tomcat.max-connections=2000"})
class MassBorrowIT extends P4bIT {

    private static final int BAGS = 100;
    private static final int USERS = 500;

    @Autowired
    private StockReconcileJob reconcileJob;

    /** PT-01：Redis 库存与 DB 空闲数一致（100）。 */
    @Test
    void twoRoundsOfConcurrentClaimsYieldExactlyOneHundred() throws Exception {
        runTwoRounds(BAGS, true);
    }

    /** PT-01b：Redis 库存预置为 150（偏高），首轮不超发，两轮累计仍恰为 100。 */
    @Test
    void inflatedRedisStockNeverOversellsAndTwoRoundsStillYieldOneHundred() throws Exception {
        runTwoRounds(150, false);
    }

    private void runTwoRounds(int redisInitial, boolean firstRoundConsistent) throws Exception {
        long station = f.station("ENABLED");
        for (int i = 0; i < BAGS; i++) {
            f.bag(station, BagStatus.IDLE);
        }
        redis.opsForValue().set(stockKey(station), String.valueOf(redisInitial));

        List<String> bags = f.bagCodes(station);
        List<String> tokens = new ArrayList<>();
        for (int i = 0; i < USERS; i++) {
            tokens.add(f.token(f.user(Role.USER, null)));
        }

        // 首轮：全部并发
        List<Integer> round1 = Concurrency.runConcurrently(USERS, i -> {
            Map<String, Object> body = Map.of("bagCode", bags.get(i % BAGS), "orderType", "PICKUP",
                    "clientRequestId", UUID.randomUUID().toString());
            return code(f.post("/api/v1/orders", body, tokens.get(i)));
        });
        long success1 = round1.stream().filter(c -> c == 0).count();
        assertThat(success1).as("首轮成功数 ≤ 100").isLessThanOrEqualTo(BAGS);
        assertThat(round1).allSatisfy(c -> assertThat(c).isIn(0, 4001, 4002, 4003));
        assertThat(f.idleCount(station)).as("首轮 IDLE 不为负且等于 100 - 成功数").isEqualTo(BAGS - (int) success1);
        if (firstRoundConsistent) {
            assertThat(ChainFixture.await(() -> String.valueOf(f.idleCount(station)).equals(redisStock(station)),
                    10_000)).as("首轮后 Redis 与 DB 一致").isTrue();
        }

        // 对账一次，再串行申领
        reconcileJob.reconcileStation(station);
        assertThat(redisStock(station)).isEqualTo(String.valueOf(f.idleCount(station)));

        List<String> remaining = f.bagCodes(station, BagStatus.IDLE);
        List<String> losers = new ArrayList<>();
        for (int i = 0; i < USERS; i++) {
            if (round1.get(i) != 0) {
                losers.add(tokens.get(i));
            }
        }
        assertThat(losers.size()).isGreaterThanOrEqualTo(remaining.size());
        for (int k = 0; k < remaining.size(); k++) {
            Map<String, Object> body = Map.of("bagCode", remaining.get(k), "orderType", "PICKUP",
                    "clientRequestId", UUID.randomUUID().toString());
            assertThat(code(f.post("/api/v1/orders", body, losers.get(k)))).as("第二轮第 %d 袋", k).isZero();
        }

        assertThat(f.idleCount(station)).as("该站 IDLE 数").isZero();
        assertThat(redisStock(station)).as("Redis 库存").isEqualTo("0");
        assertThat(f.count("SELECT COUNT(*) FROM bag_order WHERE borrow_station_id = ?", station))
                .as("该站订单数").isEqualTo(BAGS);
    }
}
