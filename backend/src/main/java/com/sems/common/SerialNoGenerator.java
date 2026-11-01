package com.sems.common;

import org.springframework.stereotype.Component;

import java.time.Clock;
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.function.Function;

/**
 * 单号序号（SDS 5.3.5）：对 (前缀, 日期) 维护内存计数，首次使用时从 DB 取当日最大单号初始化。
 * 单实例部署适用；各表单号列的 UK 兜底。用于 AL、DS、IC、BB。
 */
@Component
public class SerialNoGenerator {

    private static final DateTimeFormatter DAY = DateTimeFormatter.ofPattern("yyyyMMdd");

    private final Clock clock;
    private final Map<String, AtomicInteger> counters = new ConcurrentHashMap<>();

    public SerialNoGenerator(Clock clock) {
        this.clock = clock;
    }

    /**
     * @param prefix      AL / DS / IC / BB
     * @param maxNoLoader 入参为当日单号前缀（如 AL20261101），返回库中以它开头的最大单号，无则 null
     */
    public String next(String prefix, Function<String, String> maxNoLoader) {
        String dayPrefix = prefix + LocalDate.now(clock).format(DAY);
        AtomicInteger counter = counters.computeIfAbsent(dayPrefix, k -> new AtomicInteger(parseSerial(maxNoLoader.apply(k), k)));
        int serial = counter.incrementAndGet();
        if (serial > 9_999) {
            throw new BizException(ErrorCode.INTERNAL_ERROR, "当日单号已用尽");
        }
        return dayPrefix + String.format("%04d", serial);
    }

    private static int parseSerial(String maxNo, String dayPrefix) {
        if (maxNo == null || !maxNo.startsWith(dayPrefix) || maxNo.length() != dayPrefix.length() + 4) {
            return 0;
        }
        return Integer.parseInt(maxNo.substring(dayPrefix.length()));
    }
}
