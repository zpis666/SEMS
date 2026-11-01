package com.sems.integration;

import com.sems.common.BagCodeUtils;
import com.sems.security.Role;
import com.sems.statemachine.BagEvent;
import com.sems.statemachine.BagStateMachine;
import com.sems.statemachine.BagStatus;
import com.sems.statemachine.Operator;
import com.sems.statemachine.TransitionPayload;
import com.sems.statemachine.TransitionResult;
import com.sems.statemachine.TransitionRule;
import com.sems.statemachine.TransitionRuleProvider;
import com.sems.stock.StockAdjust;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.jdbc.core.JdbcTemplate;

import java.util.List;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicInteger;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/**
 * 真实 MySQL + Redis 下的状态机主流程（SDS 3.4.4）。
 * 测试规则 (PENDING_IN, REPAIR) 不在基线 20 个合法组合中，P3 的真实规则不会与之冲突。
 */
class BagStateMachineIT extends AbstractIT {

    private static final AtomicInteger SERIAL = new AtomicInteger(60_000);
    private static final Operator PLATFORM_ADMIN = new Operator(1L, Role.PLATFORM_ADMIN, null);

    @Autowired
    private BagStateMachine machine;

    @Autowired
    private JdbcTemplate jdbc;

    @Autowired
    private StringRedisTemplate redis;

    /** 仅本测试类的上下文装配此规则。 */
    @TestConfiguration
    static class TestRules {

        record ItPayload(boolean failAfterWrite) implements TransitionPayload {
        }

        @Bean
        TransitionRuleProvider itRuleProvider() {
            TransitionRule rule = TransitionRule.of("IT-PENDING-REPAIR")
                    .event(BagEvent.REPAIR).from(BagStatus.PENDING_IN).to(BagStatus.REPAIRING)
                    .roles(Role.PLATFORM_ADMIN)
                    .action(ctx -> {
                        ItPayload p = ctx.payload(ItPayload.class);
                        if (p != null && p.failAfterWrite()) {
                            throw new IllegalStateException("模拟事务内失败");
                        }
                    })
                    .stock(ctx -> List.of(new StockAdjust(ctx.bag().stationId(), 1)))
                    .build();
            return () -> List.of(rule);
        }
    }

    private long newStation() {
        String suffix = UUID.randomUUID().toString().substring(0, 8);
        jdbc.update("INSERT INTO station (station_code, name, address, warn_threshold, status) "
                + "VALUES (?, ?, 'test', 0, 'ENABLED')", "T" + suffix, "t-" + suffix);
        return jdbc.queryForObject("SELECT id FROM station WHERE station_code = ?", Long.class, "T" + suffix);
    }

    private String newPendingBag(long stationId) {
        String code = BagCodeUtils.build("L", "2612", SERIAL.incrementAndGet());
        jdbc.update("INSERT INTO bag (bag_code, spec, station_id, status, use_count, max_use_count, version, batch_no) "
                + "VALUES (?, 'L', ?, 'PENDING_IN', 0, 50, 0, 'BB20261201')", code, stationId);
        return code;
    }

    private String status(String code) {
        return jdbc.queryForObject("SELECT status FROM bag WHERE bag_code = ?", String.class, code);
    }

    private int version(String code) {
        return jdbc.queryForObject("SELECT version FROM bag WHERE bag_code = ?", Integer.class, code);
    }

    private int logCount(String code) {
        return jdbc.queryForObject("SELECT COUNT(*) FROM bag_transfer_log WHERE bag_code = ?", Integer.class, code);
    }

    @Test
    void commitUpdatesVersionWritesLogAndAdjustsRedisAfterCommit() {
        long station = newStation();
        String code = newPendingBag(station);
        redis.opsForValue().set("sems:stock:" + station, "5");

        TransitionResult result = machine.fire(code, BagEvent.REPAIR, PLATFORM_ADMIN,
                new TestRules.ItPayload(false));

        assertThat(result.to()).isEqualTo(BagStatus.REPAIRING);
        assertThat(status(code)).isEqualTo("REPAIRING");
        assertThat(version(code)).isEqualTo(1);
        assertThat(logCount(code)).isEqualTo(1);
        assertThat(redis.opsForValue().get("sems:stock:" + station)).isEqualTo("6");
    }

    @Test
    void rollbackLeavesDbAndRedisUnchanged() {
        long station = newStation();
        String code = newPendingBag(station);
        redis.opsForValue().set("sems:stock:" + station, "5");

        assertThatThrownBy(() -> machine.fire(code, BagEvent.REPAIR, PLATFORM_ADMIN,
                new TestRules.ItPayload(true)))
                .isInstanceOf(IllegalStateException.class);

        assertThat(status(code)).isEqualTo("PENDING_IN");
        assertThat(version(code)).isZero();
        assertThat(logCount(code)).isZero();
        assertThat(redis.opsForValue().get("sems:stock:" + station)).isEqualTo("5");
    }
}
