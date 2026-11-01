package com.sems.integration;

import com.sems.common.BagCodeUtils;
import com.sems.common.BizException;
import com.sems.common.ErrorCode;
import com.sems.stock.StockAdjust;
import com.sems.stock.StockGate;
import com.sems.stock.StockReconcileJob;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.jdbc.core.JdbcTemplate;

import java.util.List;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicInteger;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/** 真实 MySQL + Redis 下的库存闸门与对账（SDS 7.2）。 */
class StockGateIT extends AbstractIT {

    private static final AtomicInteger SERIAL = new AtomicInteger(40_000);

    @Autowired
    private StringRedisTemplate redis;

    @Autowired
    private JdbcTemplate jdbc;

    @Autowired
    private StockGate gate;

    @Autowired
    private StockReconcileJob reconcileJob;

    private long newStation() {
        String suffix = UUID.randomUUID().toString().substring(0, 8);
        jdbc.update("INSERT INTO station (station_code, name, address, warn_threshold, status) "
                + "VALUES (?, ?, 'test', 0, 'ENABLED')", "T" + suffix, "t-" + suffix);
        return jdbc.queryForObject("SELECT id FROM station WHERE station_code = ?", Long.class, "T" + suffix);
    }

    private void addIdleBags(long stationId, int count) {
        for (int i = 0; i < count; i++) {
            String code = BagCodeUtils.build("M", "2612", SERIAL.incrementAndGet());
            jdbc.update("INSERT INTO bag (bag_code, spec, station_id, status, use_count, max_use_count, version, batch_no) "
                    + "VALUES (?, 'M', ?, 'IDLE', 0, 50, 0, 'BB20261201')", code, stationId);
        }
    }

    private static String key(long stationId) {
        return "sems:stock:" + stationId;
    }

    @Test
    void missingKeyIsRebuiltFromDbOnDeduct() {
        long station = newStation();
        addIdleBags(station, 3);
        redis.delete(key(station));

        assertThat(gate.tryDeduct(station)).isTrue();
        assertThat(redis.opsForValue().get(key(station))).isEqualTo("2");
    }

    @Test
    void depletedStockThrows4003() {
        long station = newStation();
        addIdleBags(station, 1);
        redis.delete(key(station));

        assertThat(gate.tryDeduct(station)).isTrue();
        assertThatThrownBy(() -> gate.tryDeduct(station))
                .isInstanceOfSatisfying(BizException.class,
                        e -> assertThat(e.getErrorCode()).isEqualTo(ErrorCode.STOCK_INSUFFICIENT));
    }

    @Test
    void adjustDoesNotCreateMissingKey() {
        long station = newStation();
        redis.delete(key(station));

        gate.applyAdjusts(List.of(new StockAdjust(station, 1)));

        assertThat(redis.hasKey(key(station))).isFalse();
    }

    @Test
    void adjustUpdatesExistingKey() {
        long station = newStation();
        redis.opsForValue().set(key(station), "5");

        gate.applyAdjusts(List.of(new StockAdjust(station, -1)));

        assertThat(redis.opsForValue().get(key(station))).isEqualTo("4");
    }

    @Test
    void reconcileCorrectsDriftedValueFromDb() {
        long station = newStation();
        addIdleBags(station, 2);
        redis.opsForValue().set(key(station), "99");

        assertThat(reconcileJob.reconcileStation(station)).isTrue();
        assertThat(redis.opsForValue().get(key(station))).isEqualTo("2");
    }
}
