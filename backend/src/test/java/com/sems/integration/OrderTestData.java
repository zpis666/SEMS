package com.sems.integration;

import com.sems.common.BagCodeUtils;
import com.sems.security.Role;
import org.springframework.jdbc.core.JdbcTemplate;

import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ThreadLocalRandom;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicLong;

import static com.sems.integration.ApiSupport.data;

/** 订单/回收 IT 的测试数据：站点、账号、袋直接写库（测试代码允许，生产代码不允许）。 */
final class OrderTestData {

    /** V2 种子的哈希，明文 Sems@2026；账号 must_change_password=0，可直接登录。 */
    static final String SEED_HASH = "$2a$10$vk73sN7tDRyBVDjjtd0M5OqPDkR1C6H5TtImOIZJujA3x1jMtchI2";

    private static final AtomicLong PHONE_SEQ = new AtomicLong(ThreadLocalRandom.current().nextLong(1_000_000L));
    private static final AtomicInteger SERIAL = new AtomicInteger(ThreadLocalRandom.current().nextInt(1000, 90_000));

    record Account(long id, String phone) {
    }

    private final JdbcTemplate jdbc;

    OrderTestData(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    long station(String status) {
        String suffix = UUID.randomUUID().toString().substring(0, 8);
        jdbc.update("INSERT INTO station (station_code, name, address, warn_threshold, status) "
                + "VALUES (?, ?, 'test', 0, ?)", "O" + suffix, "o-" + suffix, status);
        return jdbc.queryForObject("SELECT id FROM station WHERE station_code = ?", Long.class, "O" + suffix);
    }

    Account account(Role role, Long stationId) {
        String phone = String.format("13%09d", PHONE_SEQ.incrementAndGet() % 1_000_000_000L);
        jdbc.update("INSERT INTO sys_user (phone, password_hash, nickname, role, station_id, status, "
                + "token_version, must_change_password) VALUES (?, ?, 'it', ?, ?, 'ENABLED', 0, 0)",
                phone, SEED_HASH, role.name(), stationId);
        Long id = jdbc.queryForObject("SELECT id FROM sys_user WHERE phone = ?", Long.class, phone);
        return new Account(id, phone);
    }

    String bag(long stationId, String status) {
        String code = BagCodeUtils.build("M", "2611", SERIAL.incrementAndGet());
        jdbc.update("INSERT INTO bag (bag_code, spec, station_id, status, use_count, max_use_count, version, batch_no) "
                + "VALUES (?, 'M', ?, ?, 0, 50, 0, 'BBIT')", code, stationId, status);
        return code;
    }

    String token(ApiSupport api, Account account) {
        return ApiSupport.token(api.login(account.phone(), ApiSupport.SEED_PASSWORD));
    }

    Map<String, Object> borrowBody(String bagCode, String orderType) {
        return Map.of("bagCode", bagCode, "orderType", orderType,
                "clientRequestId", UUID.randomUUID().toString());
    }

    static String orderNoOf(Map<String, Object> body) {
        return (String) data(body).get("orderNo");
    }

    /** 以 PICKUP 取袋并返回订单号；调用方须已登录。 */
    static String borrowedOrderNo(ApiSupport api, OrderTestData data, String bagCode, String token) {
        return orderNoOf(api.post("/api/v1/orders", data.borrowBody(bagCode, "PICKUP"), token));
    }

    String stationName(long stationId) {
        return jdbc.queryForObject("SELECT name FROM station WHERE id = ?", String.class, stationId);
    }

    String bagStatus(String bagCode) {
        return jdbc.queryForObject("SELECT status FROM bag WHERE bag_code = ?", String.class, bagCode);
    }

    long bagStation(String bagCode) {
        return jdbc.queryForObject("SELECT station_id FROM bag WHERE bag_code = ?", Long.class, bagCode);
    }

    int useCount(String bagCode) {
        return jdbc.queryForObject("SELECT use_count FROM bag WHERE bag_code = ?", Integer.class, bagCode);
    }

    String orderStatus(String orderNo) {
        return jdbc.queryForObject("SELECT status FROM bag_order WHERE order_no = ?", String.class, orderNo);
    }

    int idleCount(long stationId) {
        return jdbc.queryForObject("SELECT COUNT(*) FROM bag WHERE station_id = ? AND status = 'IDLE'",
                Integer.class, stationId);
    }

    int countWhere(String sql, Object... args) {
        return jdbc.queryForObject(sql, Integer.class, args);
    }
}
