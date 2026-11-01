package com.sems.integration.p3c;

import com.sems.common.BagCodeUtils;
import com.sems.module.user.entity.SysUser;
import com.sems.security.JwtService;
import com.sems.security.PasswordService;
import com.sems.security.Role;
import com.sems.statemachine.BagStatus;
import org.springframework.boot.test.web.client.TestRestTemplate;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;

import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ThreadLocalRandom;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicLong;

/**
 * P3-C 集成测试的数据与 HTTP 辅助。自建站点、用户、袋（SDS 测试口径：不依赖他组接口）。
 * 令牌直接由 JwtService 签发，与 sys_user 行一致，避免验证码与登录限流干扰用例。
 */
final class P3cFixture {

    private static final AtomicInteger SERIAL = new AtomicInteger(ThreadLocalRandom.current().nextInt(10_000, 60_000));
    private static final AtomicLong PHONE_SEQ = new AtomicLong(ThreadLocalRandom.current().nextLong(1_000_000L, 90_000_000L));

    private final JdbcTemplate jdbc;
    private final JwtService jwtService;
    private final PasswordService passwords;
    private final TestRestTemplate rest;

    P3cFixture(JdbcTemplate jdbc, JwtService jwtService, PasswordService passwords, TestRestTemplate rest) {
        this.jdbc = jdbc;
        this.jwtService = jwtService;
        this.passwords = passwords;
        this.rest = rest;
    }

    long station(String status) {
        String code = "P3C" + UUID.randomUUID().toString().substring(0, 8).toUpperCase();
        jdbc.update("INSERT INTO station (station_code, name, address, warn_threshold, status) "
                + "VALUES (?, ?, 'test', 0, ?)", code, "n-" + code, status);
        return jdbc.queryForObject("SELECT id FROM station WHERE station_code = ?", Long.class, code);
    }

    long user(Role role, Long stationId) {
        String phone = String.format("139%08d", PHONE_SEQ.incrementAndGet() % 100_000_000L);
        jdbc.update("INSERT INTO sys_user (phone, password_hash, nickname, role, station_id, status, token_version, "
                + "must_change_password) VALUES (?, ?, 'p3c', ?, ?, 'ENABLED', 0, 0)",
                phone, passwords.hash("Passw0rd"), role.name(), stationId);
        return jdbc.queryForObject("SELECT id FROM sys_user WHERE phone = ?", Long.class, phone);
    }

    String token(long userId) {
        SysUser user = jdbc.queryForObject(
                "SELECT id, role, station_id, token_version FROM sys_user WHERE id = ?",
                (rs, n) -> {
                    SysUser u = new SysUser();
                    u.setId(rs.getLong("id"));
                    u.setRole(rs.getString("role"));
                    u.setStationId(rs.getObject("station_id", Long.class));
                    u.setTokenVersion(rs.getInt("token_version"));
                    return u;
                }, userId);
        return jwtService.issue(user).token();
    }

    /** 新建一只袋（未占用的袋码），返回袋码。 */
    String bag(long stationId, BagStatus status, int useCount, int maxUse) {
        String code;
        do {
            code = BagCodeUtils.build("S", "2611", SERIAL.incrementAndGet());
        } while (count("SELECT COUNT(*) FROM bag WHERE bag_code = ?", code) > 0);
        jdbc.update("INSERT INTO bag (bag_code, spec, station_id, status, use_count, max_use_count, version, batch_no) "
                + "VALUES (?, 'S', ?, ?, ?, ?, 0, 'BB20261101')", code, stationId, status.name(), useCount, maxUse);
        return code;
    }

    String status(String bagCode) {
        return jdbc.queryForObject("SELECT status FROM bag WHERE bag_code = ?", String.class, bagCode);
    }

    long stationOf(String bagCode) {
        return jdbc.queryForObject("SELECT station_id FROM bag WHERE bag_code = ?", Long.class, bagCode);
    }

    int count(String sql, Object... args) {
        return jdbc.queryForObject(sql, Integer.class, args);
    }

    Map<String, Object> get(String path, String token) {
        return call(HttpMethod.GET, path, null, token);
    }

    Map<String, Object> post(String path, Object body, String token) {
        return call(HttpMethod.POST, path, body, token);
    }

    private Map<String, Object> call(HttpMethod method, String path, Object body, String token) {
        HttpHeaders headers = new HttpHeaders();
        headers.setContentType(MediaType.APPLICATION_JSON);
        if (token != null) {
            headers.setBearerAuth(token);
        }
        return rest.exchange(path, method, new HttpEntity<>(body, headers), Map.class).getBody();
    }

    static int code(Map<String, Object> body) {
        return (Integer) body.get("code");
    }

    @SuppressWarnings("unchecked")
    static Map<String, Object> data(Map<String, Object> body) {
        return (Map<String, Object>) body.get("data");
    }

    @SuppressWarnings("unchecked")
    static List<Map<String, Object>> items(Map<String, Object> body) {
        return (List<Map<String, Object>>) data(body).get("items");
    }

    static long id(Map<String, Object> body) {
        return ((Number) data(body).get("id")).longValue();
    }
}
