package com.sems.integration;

import com.sems.common.BagCodeUtils;
import com.sems.security.Role;
import com.sems.statemachine.BagStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;

import java.util.concurrent.atomic.AtomicInteger;

/**
 * P3-A 集成测试的数据准备（测试代码允许直接写表，生产代码不允许）。
 * 袋码使用固定 yyMM=2001，与建档接口（当前月份）产生的袋码互不重叠。
 */
final class P3aFixtures {

    static final String PHONE_PREFIX = "158";
    private static final String BATCH_NO = "BBTEST00000001";
    private static final AtomicInteger SEQ = new AtomicInteger(1);
    private static final AtomicInteger BAG_SERIAL = new AtomicInteger(1);
    private static final String HASH = new BCryptPasswordEncoder(10).encode(ApiSupport.PASSWORD);

    private P3aFixtures() {
    }

    static int next() {
        return SEQ.getAndIncrement();
    }

    static long insertStation(JdbcTemplate jdbc, int warnThreshold) {
        int n = next();
        String code = "IT" + n;
        jdbc.update("INSERT INTO station (station_code, name, address, warn_threshold, status) "
                + "VALUES (?, ?, ?, ?, 'ENABLED')", code, "集成站" + n, "测试地址" + n, warnThreshold);
        return jdbc.queryForObject("SELECT id FROM station WHERE station_code = ?", Long.class, code);
    }

    /** 插入一个已启用账号，手机号 158 开头避开种子数据，返回手机号。 */
    static String insertUser(JdbcTemplate jdbc, Role role, Long stationId) {
        String phone = PHONE_PREFIX + String.format("%08d", next());
        jdbc.update("INSERT INTO sys_user (phone, password_hash, nickname, role, station_id, status, "
                + "token_version, must_change_password) VALUES (?, ?, '测试', ?, ?, 'ENABLED', 0, 0)",
                phone, HASH, role.name(), stationId);
        return phone;
    }

    /** 插入指定状态的袋（绕过状态机，仅测试用），返回袋码。 */
    static String insertBag(JdbcTemplate jdbc, long stationId, BagStatus status) {
        String code = BagCodeUtils.build("S", "2001", BAG_SERIAL.getAndIncrement());
        jdbc.update("INSERT INTO bag (bag_code, spec, station_id, status, use_count, max_use_count, version, "
                + "batch_no) VALUES (?, 'S', ?, ?, 0, 50, 0, ?)", code, stationId, status.name(), BATCH_NO);
        return code;
    }

    static BagStatus statusOf(JdbcTemplate jdbc, String bagCode) {
        return BagStatus.valueOf(jdbc.queryForObject("SELECT status FROM bag WHERE bag_code = ?", String.class,
                bagCode));
    }

    static long countIdle(JdbcTemplate jdbc, long stationId) {
        return jdbc.queryForObject("SELECT COUNT(*) FROM bag WHERE station_id = ? AND status = 'IDLE'", Long.class,
                stationId);
    }
}
