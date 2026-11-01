package com.sems.integration.chain;

import com.sems.common.BagCodeUtils;
import com.sems.module.user.entity.SysUser;
import com.sems.security.JwtService;
import com.sems.security.Role;
import com.sems.statemachine.BagStatus;
import org.springframework.boot.test.web.client.TestRestTemplate;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;

import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ThreadLocalRandom;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicLong;
import java.util.function.BooleanSupplier;

/**
 * P4-B 集成测试的数据与 HTTP 辅助（测试代码允许直接写表，生产代码不允许）。
 * 令牌由 JwtService 按 sys_user 行签发，与回源校验一致，避免验证码与登录限流干扰用例；
 * 需要真实登录的安全用例自行调用 /api/v1/auth/login。
 * 全部 IT 共享同一库，因此站点、账号、袋码均使用随机后缀，断言只看本用例的数据。
 */
public final class ChainFixture {

    private static final String BATCH_NO = "BBP4B";
    private static final String HASH = new BCryptPasswordEncoder(10).encode("Passw0rd");
    private static final AtomicInteger SERIAL = new AtomicInteger(ThreadLocalRandom.current().nextInt(10_000, 60_000));
    private static final AtomicLong PHONE_SEQ = new AtomicLong(ThreadLocalRandom.current().nextLong(1_000_000L, 90_000_000L));

    private final JdbcTemplate jdbc;
    private final JwtService jwtService;
    private final TestRestTemplate rest;

    public ChainFixture(JdbcTemplate jdbc, JwtService jwtService, TestRestTemplate rest) {
        this.jdbc = jdbc;
        this.jwtService = jwtService;
        this.rest = rest;
    }

    public long station(String status) {
        String code = "P4B" + UUID.randomUUID().toString().substring(0, 8).toUpperCase();
        jdbc.update("INSERT INTO station (station_code, name, address, warn_threshold, status) "
                + "VALUES (?, ?, 'test', 0, ?)", code, "n-" + code, status);
        return jdbc.queryForObject("SELECT id FROM station WHERE station_code = ?", Long.class, code);
    }

    /** 手机号以 139 开头，与其他 IT 的前缀错开；返回用户 id。 */
    public long user(Role role, Long stationId) {
        String phone = String.format("139%08d", PHONE_SEQ.incrementAndGet() % 100_000_000L);
        jdbc.update("INSERT INTO sys_user (phone, password_hash, nickname, role, station_id, status, token_version, "
                + "must_change_password) VALUES (?, ?, 'p4b', ?, ?, 'ENABLED', 0, 0)",
                phone, HASH, role.name(), stationId);
        return jdbc.queryForObject("SELECT id FROM sys_user WHERE phone = ?", Long.class, phone);
    }

    public String phoneOf(long userId) {
        return jdbc.queryForObject("SELECT phone FROM sys_user WHERE id = ?", String.class, userId);
    }

    public String token(long userId) {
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

    /** 新建一只袋（袋码未被占用），返回袋码。绕过状态机，仅测试用。 */
    public String bag(long stationId, BagStatus status) {
        return bag(stationId, status, "S", 0, 50);
    }

    public String bag(long stationId, BagStatus status, String spec, int useCount, int maxUse) {
        String code;
        do {
            code = BagCodeUtils.build(spec, "2612", SERIAL.incrementAndGet());
        } while (count("SELECT COUNT(*) FROM bag WHERE bag_code = ?", code) > 0);
        jdbc.update("INSERT INTO bag (bag_code, spec, station_id, status, use_count, max_use_count, version, batch_no) "
                + "VALUES (?, ?, ?, ?, ?, ?, 0, ?)", code, spec, stationId, status.name(), useCount, maxUse, BATCH_NO);
        return code;
    }

    public String status(String bagCode) {
        return jdbc.queryForObject("SELECT status FROM bag WHERE bag_code = ?", String.class, bagCode);
    }

    public long stationOf(String bagCode) {
        return jdbc.queryForObject("SELECT station_id FROM bag WHERE bag_code = ?", Long.class, bagCode);
    }

    public int useCount(String bagCode) {
        return jdbc.queryForObject("SELECT use_count FROM bag WHERE bag_code = ?", Integer.class, bagCode);
    }

    public int idleCount(long stationId) {
        return count("SELECT COUNT(*) FROM bag WHERE station_id = ? AND status = 'IDLE'", stationId);
    }

    /** 站点内全部袋码（按袋码升序）。 */
    public List<String> bagCodes(long stationId) {
        return jdbc.queryForList("SELECT bag_code FROM bag WHERE station_id = ? ORDER BY bag_code", String.class,
                stationId);
    }

    /** 站点内指定状态的袋码（按袋码升序）。 */
    public List<String> bagCodes(long stationId, BagStatus status) {
        return jdbc.queryForList("SELECT bag_code FROM bag WHERE station_id = ? AND status = ? ORDER BY bag_code",
                String.class, stationId, status.name());
    }

    public int count(String sql, Object... args) {
        Integer n = jdbc.queryForObject(sql, Integer.class, args);
        return n == null ? 0 : n;
    }

    /** 流转日志的事件序列（按主键升序），用于断言方向与顺序。 */
    public List<Map<String, Object>> transferLog(String bagCode) {
        return jdbc.queryForList("SELECT event, from_status, to_status, stock_direction FROM bag_transfer_log "
                + "WHERE bag_code = ? ORDER BY id", bagCode);
    }

    /** 等待异步动作（审计落库、afterCommit 库存调整）完成；超时返回 false。 */
    public static boolean await(BooleanSupplier condition, long timeoutMillis) {
        long deadline = System.currentTimeMillis() + timeoutMillis;
        while (System.currentTimeMillis() < deadline) {
            if (condition.getAsBoolean()) {
                return true;
            }
            try {
                Thread.sleep(50);
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
                return false;
            }
        }
        return condition.getAsBoolean();
    }

    public Map<String, Object> get(String path, String token) {
        return call(HttpMethod.GET, path, null, token);
    }

    public Map<String, Object> post(String path, Object body, String token) {
        return call(HttpMethod.POST, path, body, token);
    }

    public Map<String, Object> put(String path, Object body, String token) {
        return call(HttpMethod.PUT, path, body, token);
    }

    public Map<String, Object> call(HttpMethod method, String path, Object body, String token) {
        HttpHeaders headers = new HttpHeaders();
        headers.setContentType(MediaType.APPLICATION_JSON);
        if (token != null) {
            headers.setBearerAuth(token);
        }
        return rest.exchange(path, method, new HttpEntity<>(body, headers), Map.class).getBody();
    }

    public static int code(Map<String, Object> body) {
        return (Integer) body.get("code");
    }

    @SuppressWarnings("unchecked")
    public static Map<String, Object> data(Map<String, Object> body) {
        return (Map<String, Object>) body.get("data");
    }

    public static String orderNo(Map<String, Object> body) {
        return (String) data(body).get("orderNo");
    }

    public static String randomUuid() {
        return UUID.randomUUID().toString();
    }
}
