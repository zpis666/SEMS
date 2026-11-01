package com.sems.integration;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.web.client.TestRestTemplate;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.jdbc.core.JdbcTemplate;

import java.util.List;
import java.util.Map;

import static com.sems.integration.ApiSupport.code;
import static com.sems.integration.ApiSupport.data;
import static com.sems.integration.ApiSupport.token;
import static com.sems.integration.ApiSupport.userId;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.fail;

/** 审计日志查询（A56）：只读、仅平台管理员；安全事件 2001 写入后可按结果查到。 */
class AuditLogQueryIT extends AbstractIT {

    private static final String ADMIN_PHONE = "13900000201";
    /** 与 V2 种子平台管理员相同的哈希（初始密码 Sems@2026）。 */
    private static final String SEED_HASH = "$2a$10$vk73sN7tDRyBVDjjtd0M5OqPDkR1C6H5TtImOIZJujA3x1jMtchI2";
    private static final String USER_PHONE = "13900000202";

    @Autowired
    private TestRestTemplate rest;

    @Autowired
    private StringRedisTemplate redis;

    @Autowired
    private JdbcTemplate jdbc;

    private ApiSupport api;
    private String adminToken;

    @BeforeEach
    void setUp() {
        api = new ApiSupport(rest, redis);
        api.flushRedis();
        jdbc.update("INSERT INTO sys_user (phone, password_hash, nickname, role, station_id, status, token_version, "
                + "must_change_password) VALUES (?, ?, '审计管理员', 'PLATFORM_ADMIN', NULL, 'ENABLED', 0, 0) "
                + "ON DUPLICATE KEY UPDATE password_hash = VALUES(password_hash), role = 'PLATFORM_ADMIN', "
                + "station_id = NULL, status = 'ENABLED', token_version = 0, must_change_password = 0",
                ADMIN_PHONE, SEED_HASH);
        adminToken = token(api.login(ADMIN_PHONE, ApiSupport.SEED_PASSWORD));
    }

    @Test
    void deniedAccessIsAuditedAndFilterableByResult() throws InterruptedException {
        api.register(USER_PHONE, ApiSupport.PASSWORD, "审计访客");
        Map<String, Object> login = api.login(USER_PHONE, ApiSupport.PASSWORD);
        String userToken = token(login);
        long uid = userId(login);

        assertThat(code(api.get("/api/v1/stats/overview", userToken))).isEqualTo(2001);

        Map<String, Object> page = awaitDenied(uid, "/api/v1/stats/overview");
        List<Map<String, Object>> records = castList(data(page).get("records"));
        assertThat(records).isNotEmpty()
                .allSatisfy(r -> {
                    assertThat(r.get("result")).isEqualTo("DENIED");
                    assertThat(r.get("userId")).isEqualTo((int) uid);
                });
        assertThat(records).anySatisfy(r -> {
            assertThat(r.get("requestUri")).isEqualTo("/api/v1/stats/overview");
            assertThat(r.get("errorCode")).isEqualTo(2001);
        });
    }

    @Test
    void userCannotQueryAuditLogsAndInvalidRangeIsRejected() {
        api.register(USER_PHONE, ApiSupport.PASSWORD, "审计访客");
        String userToken = token(api.login(USER_PHONE, ApiSupport.PASSWORD));

        assertThat(code(api.get("/api/v1/audit-logs", userToken))).isEqualTo(2001);
        assertThat(code(api.get("/api/v1/audit-logs?beginTime=2026-11-02%2000:00:00"
                + "&endTime=2026-11-01%2000:00:00", adminToken))).isEqualTo(3001);
        assertThat(code(api.get("/api/v1/audit-logs?result=UNKNOWN", adminToken))).isEqualTo(3001);
    }

    private Map<String, Object> awaitDenied(long userId, String uri) throws InterruptedException {
        long deadline = System.currentTimeMillis() + 3000;
        while (System.currentTimeMillis() < deadline) {
            Map<String, Object> body = api.get("/api/v1/audit-logs?result=DENIED&userId=" + userId
                    + "&pageSize=20", adminToken);
            if (code(body) != 0) {
                fail("审计查询失败: " + ApiSupport.message(body));
            }
            boolean found = castList(data(body).get("records")).stream()
                    .anyMatch(r -> uri.equals(r.get("requestUri")) && Integer.valueOf(2001).equals(r.get("errorCode")));
            if (found) {
                return body;
            }
            Thread.sleep(100);
        }
        return fail("3 秒内未查到 2001 审计记录");
    }

    @SuppressWarnings("unchecked")
    private static List<Map<String, Object>> castList(Object value) {
        return (List<Map<String, Object>>) value;
    }
}
