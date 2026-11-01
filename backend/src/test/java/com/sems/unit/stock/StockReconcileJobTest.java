package com.sems.unit.stock;

import com.sems.config.SemsProperties;
import com.sems.stock.StockMapper;
import com.sems.stock.StockReconcileJob;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.core.ValueOperations;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneId;
import java.util.concurrent.Executor;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class StockReconcileJobTest {

    private static final String KEY = "sems:stock:10";
    private static final String INIT_KEY = "sems:stock:init:10";

    private StringRedisTemplate redis;
    private ValueOperations<String, String> values;
    private StockMapper stockMapper;
    private StockReconcileJob job;
    private Executor direct;

    @BeforeEach
    @SuppressWarnings("unchecked")
    void setUp() {
        redis = mock(StringRedisTemplate.class);
        values = mock(ValueOperations.class);
        when(redis.opsForValue()).thenReturn(values);
        stockMapper = mock(StockMapper.class);
        SemsProperties props = new SemsProperties();
        SemsProperties.Stock stock = new SemsProperties.Stock();
        stock.setCacheTtlHours(24);
        stock.setInitLockSeconds(5);
        stock.setInstantReconcileCooldownSeconds(30);
        stock.setReconcileReadGapSeconds(0);
        props.setStock(stock);
        Clock clock = Clock.fixed(Instant.parse("2026-11-01T02:00:00Z"), ZoneId.of("Asia/Shanghai"));
        direct = Runnable::run;
        job = new StockReconcileJob(redis, stockMapper, props, clock, direct);
        when(values.setIfAbsent(eq(INIT_KEY), anyString(), any(Duration.class))).thenReturn(true);
    }

    @Test
    void divergentReadsAreNotWrittenBack() {
        when(stockMapper.countIdle(10L)).thenReturn(2L, 3L);
        when(values.get(KEY)).thenReturn("9");

        assertThat(job.reconcileStation(10L)).isFalse();
        verify(values, never()).set(eq(KEY), anyString(), any(Duration.class));
        verify(redis).delete(INIT_KEY);
    }

    @Test
    void stableReadsDifferentFromCacheAreWrittenBack() {
        when(stockMapper.countIdle(10L)).thenReturn(2L, 2L);
        when(values.get(KEY)).thenReturn("9");

        assertThat(job.reconcileStation(10L)).isTrue();
        verify(values).set(eq(KEY), eq("2"), any(Duration.class));
    }

    @Test
    void matchingCacheOnlyRefreshesTtl() {
        when(stockMapper.countIdle(10L)).thenReturn(2L, 2L);
        when(values.get(KEY)).thenReturn("2");

        assertThat(job.reconcileStation(10L)).isFalse();
        verify(values, never()).set(eq(KEY), anyString(), any(Duration.class));
        verify(redis).expire(eq(KEY), any(Duration.class));
    }

    @Test
    void skipsStationWhenRebuildLockIsHeld() {
        when(values.setIfAbsent(eq(INIT_KEY), anyString(), any(Duration.class))).thenReturn(false);

        assertThat(job.reconcileStation(10L)).isFalse();
        verify(stockMapper, never()).countIdle(10L);
    }

    @Test
    void instantReconcileIsThrottledPerStation() {
        when(stockMapper.countIdle(10L)).thenReturn(2L, 2L);
        when(values.get(KEY)).thenReturn("2");

        job.reconcileSoon(10L);
        job.reconcileSoon(10L);

        verify(values, times(1)).setIfAbsent(eq(INIT_KEY), anyString(), any(Duration.class));
    }
}
