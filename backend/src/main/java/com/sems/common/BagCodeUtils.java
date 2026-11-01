package com.sems.common;

import java.util.regex.Pattern;

/**
 * 袋码规则（基线 10.1，唯一定义）：SJB-{规格}-{yyMM}-{5位流水}-{校验位}。
 * 校验位：码体 10 字符按位加权求和（权重 1..10），对 31 取模查 ALPHABET31。
 */
public final class BagCodeUtils {

    public static final Pattern PATTERN = Pattern.compile("^SJB-[SML]-\\d{4}-\\d{5}-[0-9A-HJ-NP-RT-X]$");

    /** 31 个字符，去掉易混的 I、O、S、Y、Z。 */
    static final String ALPHABET31 = "0123456789ABCDEFGHJKLMNPQRTUVWX";

    private BagCodeUtils() {
    }

    public static boolean isValid(String code) {
        if (code == null || !PATTERN.matcher(code).matches()) {
            return false;
        }
        // 码体 = 规格 + yyMM + 流水，即 SJB-X-YYMM-NNNNN-C 中去掉前缀与分隔符的 10 字符
        String body = code.charAt(4) + code.substring(6, 10) + code.substring(11, 16);
        return checkChar(body) == code.charAt(code.length() - 1);
    }

    /** 由 10 字符码体计算校验位。 */
    public static char checkChar(String body10) {
        if (body10 == null || body10.length() != 10) {
            throw new IllegalArgumentException("码体须为 10 个字符");
        }
        int sum = 0;
        for (int i = 0; i < body10.length(); i++) {
            sum += (i + 1) * value(body10.charAt(i));
        }
        return ALPHABET31.charAt(sum % 31);
    }

    /** 生成完整袋码。spec ∈ {S, M, L}，serial 为 1..99999。 */
    public static String build(String spec, String yyMM, int serial) {
        if (spec == null || !spec.matches("[SML]")) {
            throw new IllegalArgumentException("规格须为 S、M、L");
        }
        if (yyMM == null || !yyMM.matches("\\d{4}")) {
            throw new IllegalArgumentException("yyMM 须为 4 位数字");
        }
        if (serial < 1 || serial > 99_999) {
            throw new IllegalArgumentException("流水号须在 1~99999 之间");
        }
        String serialText = String.format("%05d", serial);
        String body = spec + yyMM + serialText;
        return "SJB-" + spec + "-" + yyMM + "-" + serialText + "-" + checkChar(body);
    }

    private static int value(char c) {
        return Character.isDigit(c) ? c - '0' : c - 'A' + 10;
    }
}
