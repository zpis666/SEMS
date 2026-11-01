package com.sems.common;

import jakarta.servlet.http.HttpServletRequest;

import java.util.Set;
import java.util.regex.Pattern;

/**
 * 客户端 IP 解析（基线第 10 章）。只有直连来自受信代理（回环）时才采信 X-Real-IP；
 * 全项目禁止读取 X-Forwarded-For。
 */
public final class IpUtils {

    static final String REAL_IP_HEADER = "X-Real-IP";

    private static final Set<String> TRUSTED_PROXIES = Set.of("127.0.0.1", "0:0:0:0:0:0:0:1", "::1");

    private static final Pattern IPV4 = Pattern.compile(
            "^((25[0-5]|2[0-4]\\d|1\\d\\d|[1-9]?\\d)\\.){3}(25[0-5]|2[0-4]\\d|1\\d\\d|[1-9]?\\d)$");
    private static final Pattern IPV6 = Pattern.compile("^[0-9A-Fa-f:.]{2,45}$");

    private IpUtils() {
    }

    public static String clientIp(HttpServletRequest request) {
        String remote = request.getRemoteAddr();
        if (remote != null && TRUSTED_PROXIES.contains(remote)) {
            String realIp = request.getHeader(REAL_IP_HEADER);
            if (isIp(realIp)) {
                return realIp.trim();
            }
        }
        return remote;
    }

    static boolean isIp(String value) {
        if (value == null) {
            return false;
        }
        String ip = value.trim();
        if (IPV4.matcher(ip).matches()) {
            return true;
        }
        return ip.contains(":") && IPV6.matcher(ip).matches();
    }
}
