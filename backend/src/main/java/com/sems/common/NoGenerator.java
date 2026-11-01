package com.sems.common;

import java.security.SecureRandom;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;

/**
 * 单号格式（基线第 5 章）。序号由调用方在事务内取当日最大值 + 1 后传入，本类只负责格式化。
 */
public final class NoGenerator {

    private static final DateTimeFormatter DAY = DateTimeFormatter.ofPattern("yyyyMMdd");
    private static final DateTimeFormatter SECOND = DateTimeFormatter.ofPattern("yyyyMMddHHmmss");
    private static final SecureRandom RANDOM = new SecureRandom();

    private NoGenerator() {
    }

    /** 订单号 OD{yyyyMMddHHmmss}{4位随机}。 */
    public static String orderNo(LocalDateTime now) {
        return "OD" + now.format(SECOND) + String.format("%04d", RANDOM.nextInt(10_000));
    }

    /** 调拨单号 AL{yyyyMMdd}{4位序号}。 */
    public static String allocationNo(LocalDate day, int serial) {
        return prefixed("AL", day, serial);
    }

    /** 消毒批次号 DS{yyyyMMdd}{4位序号}。 */
    public static String disinfectBatchNo(LocalDate day, int serial) {
        return prefixed("DS", day, serial);
    }

    /** 盘点单号 IC{yyyyMMdd}{4位序号}。 */
    public static String inventoryCheckNo(LocalDate day, int serial) {
        return prefixed("IC", day, serial);
    }

    /** 袋建档批次号 BB{yyyyMMdd}{4位序号}。 */
    public static String bagBatchNo(LocalDate day, int serial) {
        return prefixed("BB", day, serial);
    }

    private static String prefixed(String prefix, LocalDate day, int serial) {
        if (serial < 1 || serial > 9_999) {
            throw new IllegalArgumentException("当日序号须在 1~9999 之间");
        }
        return prefix + day.format(DAY) + String.format("%04d", serial);
    }
}
