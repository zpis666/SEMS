package com.sems.stock;

import com.sems.config.SemsProperties;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import java.time.Clock;
import java.time.Duration;
import java.util.Map;
import java.util.Objects;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.Executor;
import java.util.concurrent.atomic.AtomicBoolean;

/**
 * 库存对账（基线 4.5，SDS 7.2.6）。定时对账（C-13）与单站即时对账（C-27 节流）共用同一算法。
 */
@Slf4j
@Component
public class StockReconcileJob {

    private final StringRedisTemplate redis;
    private final StockMapper stockMapper;
    private final SemsProperties props;
    private final Clock clock;
    private final Executor executor;
    private final Map<Long, Long> lastInstantRunAt = new ConcurrentHashMap<>();

    public StockReconcileJob(StringRedisTemplate redis, StockMapper stockMapper, SemsProperties props,
                             Clock clock, @Qualifier("stockExecutor") Executor executor) {
        this.redis = redis;
        this.stockMapper = stockMapper;
        this.props = props;
        this.clock = clock;
        this.executor = executor;
    }

    @Scheduled(cron = "${sems.job.reconcile-cron}")
    public void reconcileAll() {
        for (Long stationId : stockMapper.listAllStationIds()) {
            try {
                reconcileStation(stationId);
            } catch (RuntimeException e) {
                log.warn("库存对账失败，下一轮再试 station={}", stationId, e);
            }
        }
    }

    /**
     * 单站对账。两次 DB 读数（间隔 C-28）一致且与 Redis 不同才覆盖写回；与重建互斥。
     *
     * @return true 表示本次写回了修正值
     */
    public boolean reconcileStation(long stationId) {
        String key = StockGate.KEY.formatted(stationId);
        String initKey = StockGate.INIT_KEY.formatted(stationId);
        Boolean locked = redis.opsForValue().setIfAbsent(initKey, "1",
                Duration.ofSeconds(props.getStock().getInitLockSeconds()));
        if (!Boolean.TRUE.equals(locked)) {
            return false;
        }
        try {
            long first = stockMapper.countIdle(stationId);
            pause(props.getStock().getReconcileReadGapSeconds());
            long second = stockMapper.countIdle(stationId);
            String cached = redis.opsForValue().get(key);
            if (first == second && !String.valueOf(second).equals(cached)) {
                redis.opsForValue().set(key, String.valueOf(second), cacheTtl());
                log.info("库存对账修正 station={}: {} -> {}", stationId, cached, second);
                return true;
            }
            if (cached != null) {
                redis.expire(key, cacheTtl());
            }
            return false;
        } finally {
            redis.delete(initKey);
        }
    }

    /**
     * 单站即时对账（SDS 7.2.3）：每站 C-27 内至多一次，异步执行，不占用请求线程。
     */
    public void reconcileSoon(long stationId) {
        long now = clock.millis();
        long cooldownMillis = props.getStock().getInstantReconcileCooldownSeconds() * 1000L;
        AtomicBoolean granted = new AtomicBoolean(false);
        lastInstantRunAt.compute(stationId, (id, last) -> {
            if (last != null && now - last < cooldownMillis) {
                return last;
            }
            granted.set(true);
            return now;
        });
        if (granted.get()) {
            executor.execute(() -> reconcileQuietly(stationId));
        }
    }

    private void reconcileQuietly(long stationId) {
        try {
            reconcileStation(stationId);
        } catch (RuntimeException e) {
            log.warn("即时对账失败，由定时对账收敛 station={}", stationId, e);
        }
    }

    private Duration cacheTtl() {
        return Duration.ofHours(props.getStock().getCacheTtlHours());
    }

    private static void pause(int seconds) {
        if (seconds <= 0) {
            return;
        }
        try {
            Thread.sleep(seconds * 1000L);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
        }
    }
}
