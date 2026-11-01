package com.sems.integration.concurrency;

import com.sems.integration.chain.P4bIT;
import com.sems.security.Role;
import com.sems.stock.StockGate;
import com.sems.statemachine.BagStatus;
import org.junit.jupiter.api.Test;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static com.sems.integration.chain.ChainFixture.code;
import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.Mockito.doReturn;

/**
 * SDS 12.4 PT-01c：Redis 闸门不可用（以 tryDeduct 返回 false 模拟连接失败降级，基线 4.5）。
 * 共享容器不停止；只在本类内用 spy 替换闸门的返回值，本类上下文与其他 IT 隔离。
 * 无闸门即无误拒：单轮成功数恰为 100，其余只能是 4001/4002（只靠条件更新，见断言说明）。
 */
@TestPropertySource(properties = {
        "spring.datasource.hikari.maximum-pool-size=40",
        "server.tomcat.threads.max=600",
        "server.tomcat.max-connections=2000"})
class MassBorrowNoGateIT extends P4bIT {

    private static final int BAGS = 100;
    private static final int USERS = 500;

    @MockitoSpyBean
    private StockGate stockGate;

    @Test
    void withoutGateSingleRoundYieldsExactlyOneHundred() throws Exception {
        doReturn(false).when(stockGate).tryDeduct(anyLong());

        long station = f.station("ENABLED");
        for (int i = 0; i < BAGS; i++) {
            f.bag(station, BagStatus.IDLE);
        }
        List<String> bags = f.bagCodes(station);
        List<String> tokens = new ArrayList<>();
        for (int i = 0; i < USERS; i++) {
            tokens.add(f.token(f.user(Role.USER, null)));
        }

        List<Integer> codes = Concurrency.runConcurrently(USERS, i -> {
            Map<String, Object> body = Map.of("bagCode", bags.get(i % BAGS), "orderType", "PICKUP",
                    "clientRequestId", UUID.randomUUID().toString());
            return code(f.post("/api/v1/orders", body, tokens.get(i)));
        });

        assertThat(codes.stream().filter(c -> c == 0).count()).as("单轮成功数").isEqualTo(BAGS);
        // 同袋后来者在条件更新前读到的是 IDLE → 4002；读到已被领走的状态 → 状态机先于条件更新判定，返回 4001
        assertThat(codes.stream().filter(c -> c != 0)).allSatisfy(c -> assertThat(c).isIn(4001, 4002));
        assertThat(f.idleCount(station)).isZero();
        assertThat(f.count("SELECT COUNT(*) FROM bag_order WHERE borrow_station_id = ?", station)).isEqualTo(BAGS);
    }
}
