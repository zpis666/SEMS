package com.sems.unit.stock;

import com.sems.common.BizException;
import com.sems.common.ErrorCode;
import com.sems.config.SemsProperties;
import com.sems.stock.StockAdjust;
import com.sems.stock.StockGate;
import com.sems.stock.StockMapper;
import com.sems.stock.StockReconcileJob;
import io.lettuce.core.RedisCommandExecutionException;
import io.lettuce.core.RedisException;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.dao.DataAccessResourceFailureException;
import org.springframework.data.redis.RedisConnectionFailureException;
import org.springframework.data.redis.RedisSystemException;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.core.ValueOperations;
import org.springframework.transaction.CannotCreateTransactionException;
import org.springframework.transaction.TransactionSystemException;

import java.time.Duration;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class StockGateTest {

    private static final String KEY = "sems:stock:10";

    private StringRedisTemplate redis;
    private ValueOperations<String, String> values;
    private StockMapper stockMapper;
    private StockReconcileJob reconcileJob;
    private StockGate gate;

    @BeforeEach
    @SuppressWarnings("unchecked")
    void setUp() {
        redis = mock(StringRedisTemplate.class);
        values = mock(ValueOperations.class);
        when(redis.opsForValue()).thenReturn(values);
        stockMapper = mock(StockMapper.class);
        reconcileJob = mock(StockReconcileJob.class);
        SemsProperties props = new SemsProperties();
        SemsProperties.Stock stock = new SemsProperties.Stock();
        stock.setCacheTtlHours(24);
        stock.setInitLockSeconds(5);
        props.setStock(stock);
        gate = new StockGate(redis, stockMapper, props, reconcileJob);
    }

    /** 扣减脚本只有 KEYS 参数（2 个实参），调整脚本多一个 ARGV。 */
    private void deductReturns(Object first, Object... rest) {
        when(redis.execute(any(), anyList())).thenReturn(first, rest);
    }

    @Test
    void deductSucceedsWhenLuaReturnsOne() {
        deductReturns(1L);

        assertThat(gate.tryDeduct(10L)).isTrue();
    }

    @Test
    void zeroStockThrows4003AndSchedulesReconcile() {
        deductReturns(0L);

        assertThatThrownBy(() -> gate.tryDeduct(10L))
                .isInstanceOfSatisfying(BizException.class,
                        e -> assertThat(e.getErrorCode()).isEqualTo(ErrorCode.STOCK_INSUFFICIENT));
        verify(reconcileJob).reconcileSoon(10L);
    }

    @Test
    void missingKeyIsRebuiltFromDbThenRetried() {
        deductReturns(-1L, 1L);
        when(values.setIfAbsent(eq("sems:stock:init:10"), anyString(), any(Duration.class))).thenReturn(true);
        when(stockMapper.countIdle(10L)).thenReturn(5L);
        when(values.setIfAbsent(eq(KEY), eq("5"), any(Duration.class))).thenReturn(true);

        assertThat(gate.tryDeduct(10L)).isTrue();
        verify(values).setIfAbsent(eq(KEY), eq("5"), any(Duration.class));
    }

    @Test
    void keyStillMissingAfterRetryDegradesWithoutError() {
        deductReturns(-1L, -1L);
        when(values.setIfAbsent(eq("sems:stock:init:10"), anyString(), any(Duration.class))).thenReturn(false);

        assertThat(gate.tryDeduct(10L)).isFalse();
    }

    @Test
    void redisConnectionFailureDegradesToSkipGate() {
        when(redis.execute(any(), anyList())).thenThrow(new RedisConnectionFailureException("down"));

        assertThat(gate.tryDeduct(10L)).isFalse();
    }

    @Test
    void connectionCauseInsideRedisSystemExceptionDegrades() {
        when(redis.execute(any(), anyList()))
                .thenThrow(new RedisSystemException("wrapped", new RedisConnectionFailureException("down")));

        assertThat(gate.tryDeduct(10L)).isFalse();
    }

    @Test
    void rejectedCommandWhileDisconnectedDegradesToSkipGate() {
        when(redis.execute(any(), anyList())).thenThrow(new RedisSystemException("断线",
                new RedisException("Currently not connected. Commands are rejected.")));

        assertThat(gate.tryDeduct(10L)).isFalse();
    }

    @Test
    void luaErrorReplyIsRethrownNotDegraded() {
        when(redis.execute(any(), anyList())).thenThrow(new RedisSystemException("ERR",
                new RedisCommandExecutionException("ERR Error running script")));

        assertThatThrownBy(() -> gate.tryDeduct(10L)).isInstanceOf(RedisSystemException.class);
    }

    @Test
    void nonConnectionErrorIsRethrown() {
        when(redis.execute(any(), anyList())).thenThrow(new IllegalStateException("bug"));

        assertThatThrownBy(() -> gate.tryDeduct(10L)).isInstanceOf(IllegalStateException.class);
    }

    @Test
    void compensateIncrementsOnceThroughAdjustScript() {
        gate.compensate(10L);

        verify(redis, times(1)).execute(any(), eq(List.of(KEY)), eq("1"));
    }

    @Test
    void compensateSwallowsRedisFailure() {
        when(redis.execute(any(), anyList(), anyString())).thenThrow(new RedisConnectionFailureException("down"));

        assertThatCode(() -> gate.compensate(10L)).doesNotThrowAnyException();
    }

    @Test
    void applyAdjustsContinuesAfterOneFailure() {
        when(redis.execute(any(), eq(List.of(KEY)), eq("-1"))).thenThrow(new IllegalStateException("boom"));

        assertThatCode(() -> gate.applyAdjusts(List.of(new StockAdjust(10L, -1), new StockAdjust(10L, 1))))
                .doesNotThrowAnyException();
        verify(redis, times(1)).execute(any(), eq(List.of(KEY)), eq("1"));
    }

    @Test
    void applyAdjustsWithEmptyListDoesNothing() {
        gate.applyAdjusts(List.of());

        verify(redis, never()).execute(any(), anyList(), anyString());
    }

    @Test
    void onlySubmissionFailuresCountAsUnknownOutcome() {
        assertThat(StockGate.isCommitOutcomeUnknown(new TransactionSystemException("x"))).isTrue();
        assertThat(StockGate.isCommitOutcomeUnknown(new DataAccessResourceFailureException("x"))).isTrue();
        assertThat(StockGate.isCommitOutcomeUnknown(new CannotCreateTransactionException("x"))).isTrue();
        assertThat(StockGate.isCommitOutcomeUnknown(new BizException(ErrorCode.CONCURRENT_CONFLICT))).isFalse();
        assertThat(StockGate.isCommitOutcomeUnknown(new IllegalStateException("x"))).isFalse();
    }
}
