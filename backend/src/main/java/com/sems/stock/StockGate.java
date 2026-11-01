package com.sems.stock;

import com.sems.common.BizException;
import com.sems.common.ErrorCode;
import com.sems.config.SemsProperties;
import lombok.extern.slf4j.Slf4j;
import org.springframework.core.io.ClassPathResource;
import org.springframework.dao.DataAccessResourceFailureException;
import org.springframework.dao.QueryTimeoutException;
import org.springframework.data.redis.RedisConnectionFailureException;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.core.script.DefaultRedisScript;
import org.springframework.stereotype.Component;
import org.springframework.transaction.CannotCreateTransactionException;
import org.springframework.transaction.TransactionSystemException;

import java.time.Duration;
import java.util.List;
import java.util.Optional;

/**
 * Redis 库存闸门（基线 4.5，SDS 7.2.3~7.2.5）。闸门只削峰，不是权威：防超发靠数据库条件更新。
 */
@Slf4j
@Component
public class StockGate {

    static final String KEY = "sems:stock:%d";
    static final String INIT_KEY = "sems:stock:init:%d";

    private static final long DEDUCT_NOT_EXISTS = -1L;
    private static final long DEDUCT_NO_STOCK = 0L;

    private final StringRedisTemplate redis;
    private final StockMapper stockMapper;
    private final SemsProperties props;
    private final StockReconcileJob reconcileJob;
    private final DefaultRedisScript<Long> deductScript = script("lua/stock_deduct.lua");
    private final DefaultRedisScript<Long> adjustScript = script("lua/stock_adjust.lua");

    public StockGate(StringRedisTemplate redis, StockMapper stockMapper, SemsProperties props,
                     StockReconcileJob reconcileJob) {
        this.redis = redis;
        this.stockMapper = stockMapper;
        this.props = props;
        this.reconcileJob = reconcileJob;
    }

    /**
     * 申领预扣。
     *
     * @return true 已预扣（事务失败须补偿）；false Redis 不可用，跳过闸门
     * @throws BizException 4003 库存不足
     */
    public boolean tryDeduct(long stationId) {
        String key = KEY.formatted(stationId);
        try {
            long r = runDeduct(key);
            if (r == DEDUCT_NOT_EXISTS) {
                rebuild(stationId);
                r = runDeduct(key);
                if (r == DEDUCT_NOT_EXISTS) {
                    log.warn("库存键重建未完成，跳过闸门 station={}", stationId);
                    return false;
                }
            }
            if (r == DEDUCT_NO_STOCK) {
                reconcileJob.reconcileSoon(stationId);
                throw new BizException(ErrorCode.STOCK_INSUFFICIENT);
            }
            return true;
        } catch (RuntimeException e) {
            if (!isConnectionFailure(e)) {
                throw e;
            }
            log.warn("Redis 不可用，申领跳过闸门 station={}", stationId, e);
            return false;
        }
    }

    /** 键不存在时以 SET NX 互斥从 DB 重建（SDS 7.2.3）。 */
    void rebuild(long stationId) {
        Boolean locked = redis.opsForValue().setIfAbsent(INIT_KEY.formatted(stationId), "1",
                Duration.ofSeconds(props.getStock().getInitLockSeconds()));
        if (Boolean.TRUE.equals(locked)) {
            long count = stockMapper.countIdle(stationId);
            redis.opsForValue().setIfAbsent(KEY.formatted(stationId), String.valueOf(count), cacheTtl());
        } else {
            sleepQuietly(50);
        }
    }

    /**
     * 同请求补偿的执行部分（SDS 7.2.4）。是否需要补偿、是否只一次由 BagStateMachine 判定。
     * 补偿失败只记日志，由定时对账收敛。
     */
    public void compensate(long stationId) {
        try {
            adjust(stationId, 1);
        } catch (RuntimeException e) {
            log.error("补偿失败，待对账收敛 station={}", stationId, e);
        }
    }

    /** 提交后调整（SDS 7.2.5）：逐条执行，每条独立兜底。 */
    public void applyAdjusts(List<StockAdjust> adjusts) {
        for (StockAdjust a : adjusts) {
            try {
                adjust(a.stationId(), a.delta());
            } catch (RuntimeException e) {
                log.warn("库存调整失败，待对账收敛 station={}", a.stationId(), e);
            }
        }
    }

    /**
     * 提交结果未知的异常类型（SDS 7.2.4）：提交阶段的三类异常之外，都视为确定回滚。
     */
    public static boolean isCommitOutcomeUnknown(RuntimeException e) {
        return e instanceof TransactionSystemException
                || e instanceof DataAccessResourceFailureException
                || e instanceof CannotCreateTransactionException;
    }

    /**
     * Redis 连接类异常（沿 cause 链查找）。业务异常与其他运行时异常不属于此类，须上抛。
     */
    static boolean isConnectionFailure(Throwable e) {
        for (Throwable t = e; t != null; t = t.getCause()) {
            if (t instanceof RedisConnectionFailureException
                    || t instanceof QueryTimeoutException
                    || t instanceof io.lettuce.core.RedisConnectionException
                    || t instanceof io.lettuce.core.RedisCommandTimeoutException) {
                return true;
            }
            if (t.getCause() == t) {
                break;
            }
        }
        return false;
    }

    private long runDeduct(String key) {
        Long r = redis.execute(deductScript, List.of(key));
        return Optional.ofNullable(r).orElse(DEDUCT_NOT_EXISTS);
    }

    /** 增减库存。键不存在时 Lua 返回 nil，此处不建键（SDS 7.2.2）。 */
    private void adjust(long stationId, int delta) {
        redis.execute(adjustScript, List.of(KEY.formatted(stationId)), String.valueOf(delta));
    }

    private Duration cacheTtl() {
        return Duration.ofHours(props.getStock().getCacheTtlHours());
    }

    private static DefaultRedisScript<Long> script(String location) {
        DefaultRedisScript<Long> script = new DefaultRedisScript<>();
        script.setLocation(new ClassPathResource(location));
        script.setResultType(Long.class);
        return script;
    }

    private static void sleepQuietly(long millis) {
        try {
            Thread.sleep(millis);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
        }
    }
}
