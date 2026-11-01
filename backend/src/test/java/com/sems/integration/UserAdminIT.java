package com.sems.integration;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.web.client.TestRestTemplate;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.jdbc.core.JdbcTemplate;

import java.util.Map;

import static com.sems.integration.ApiSupport.code;
import static com.sems.integration.ApiSupport.data;
import static com.sems.integration.ApiSupport.token;
import static com.sems.integration.ApiSupport.userId;
import static org.assertj.core.api.Assertions.assertThat;

class UserAdminIT extends AbstractIT {

    /** V2 种子平台管理员的哈希（初始密码 Sems@2026）。每个用例前还原，保证用例互不影响。 */
    private static final String SEED_HASH = "$2a$10$vk73sN7tDRyBVDjjtd0M5OqPDkR1C6H5TtImOIZJujA3x1jMtchI2";
    private static final String SEED_PHONE = "13800000000";
    private static final String NEW_PASSWORD = "NewPass123";

    @Autowired
    private TestRestTemplate rest;

    @Autowired
    private StringRedisTemplate redis;

    @Autowired
    private JdbcTemplate jdbc;

    private ApiSupport api;

    @BeforeEach
    void setUp() {
        api = new ApiSupport(rest, redis);
        api.flushRedis();
        jdbc.update("UPDATE sys_user SET password_hash = ?, must_change_password = 1, status = 'ENABLED', "
                + "token_version = 0 WHERE phone = ?", SEED_HASH, SEED_PHONE);
    }

    @Test
    void firstLoginForcesPasswordChangeAndOldTokenIsRevoked() {
        Map<String, Object> first = api.login(SEED_PHONE, ApiSupport.SEED_PASSWORD);
        String oldToken = token(first);
        assertThat(code(first)).isZero();
        assertThat(((Map<?, ?>) data(first).get("user")).get("mustChangePassword")).isEqualTo(true);

        assertThat(code(api.get("/api/v1/users", oldToken))).isEqualTo(1006);

        assertThat(code(api.put("/api/v1/users/me/password", Map.of(
                "oldPassword", ApiSupport.SEED_PASSWORD, "newPassword", NEW_PASSWORD), oldToken))).isZero();
        assertThat(code(api.get("/api/v1/users", oldToken))).isEqualTo(1001);

        Map<String, Object> second = api.login(SEED_PHONE, NEW_PASSWORD);
        assertThat(code(api.get("/api/v1/users", token(second)))).isZero();
    }

    @Test
    void platformCreatesStationAdminAndAccountChangesRevokeTokens() {
        String adminToken = token(loginAsPlatformAdmin());
        long selfId = userId(api.login(SEED_PHONE, NEW_PASSWORD));
        long stationId = stationId("ST002");
        String phone = "13700000002";

        Map<String, Object> created = api.post("/api/v1/users", Map.of(
                "phone", phone, "nickname", "测试站管", "role", "STATION_ADMIN", "stationId", stationId),
                adminToken);
        assertThat(code(created)).isZero();
        String initial = (String) data(created).get("initialPassword");
        assertThat(initial).isNotBlank();
        long adminId = ((Number) data(created).get("id")).longValue();

        // 创建时的初始密码只出现一次，之后列表中只有掩码手机号
        Map<String, Object> listed = api.get("/api/v1/users?phone=1370000&pageSize=10", adminToken);
        assertThat(code(listed)).isZero();
        assertThat(listed.toString()).doesNotContain(phone).contains("137****0002");

        // 站管首次登录：只能访问白名单接口
        String stationToken = token(api.login(phone, initial));
        assertThat(code(api.get("/api/v1/users/me", stationToken))).isZero();

        // 只改昵称不吊销；改站点即吊销（token_version+1）
        assertThat(code(api.put("/api/v1/users/" + adminId, Map.of(
                "nickname", "改名后", "role", "STATION_ADMIN", "stationId", stationId), adminToken))).isZero();
        assertThat(code(api.get("/api/v1/users/me", stationToken))).isZero();
        assertThat(code(api.put("/api/v1/users/" + adminId, Map.of(
                "nickname", "改名后", "role", "STATION_ADMIN", "stationId", stationId(
                        "ST001")), adminToken))).isZero();
        assertThat(code(api.get("/api/v1/users/me", stationToken))).isEqualTo(1001);

        // 不能禁用自己，不能改自己的角色
        assertThat(code(api.put("/api/v1/users/" + selfId + "/status",
                Map.of("status", "DISABLED"), adminToken))).isEqualTo(3001);
        assertThat(code(api.put("/api/v1/users/" + selfId, Map.of(
                "nickname", "平台", "role", "USER"), adminToken))).isEqualTo(3001);

        // 平台重置密码：旧令牌失效，新密码重新登录后仍须改密
        String resetPassword = (String) data(api.post("/api/v1/users/" + adminId + "/password-reset",
                null, adminToken)).get("initialPassword");
        assertThat(resetPassword).isNotEqualTo(initial);
        Map<String, Object> reLogin = api.login(phone, resetPassword);
        assertThat(code(reLogin)).isZero();
        String resetToken = token(reLogin);
        assertThat(code(api.get("/api/v1/users/me", resetToken))).isZero();

        // 禁用后即使 tv 也已不一致，仍优先返回 1005
        assertThat(code(api.put("/api/v1/users/" + adminId + "/status",
                Map.of("status", "DISABLED"), adminToken))).isZero();
        assertThat(code(api.get("/api/v1/users/me", resetToken))).isEqualTo(1005);

        // 手机号重复
        assertThat(code(api.post("/api/v1/users", Map.of(
                "phone", phone, "nickname", "重复", "role", "PLATFORM_ADMIN"), adminToken))).isEqualTo(3003);
    }

    @Test
    void userIsForbiddenFromAdminApiAndDenialIsAudited() throws InterruptedException {
        String phone = "13600000006";
        api.register(phone, ApiSupport.PASSWORD, "普通用户");
        String userToken = token(api.login(phone, ApiSupport.PASSWORD));

        assertThat(code(api.get("/api/v1/users", userToken))).isEqualTo(2001);
        assertThat(waitForDeniedAudit("/api/v1/users")).isTrue();

        // 只改昵称不递增 token_version
        assertThat(code(api.put("/api/v1/users/me", Map.of("nickname", "新昵称"), userToken))).isZero();
        assertThat(code(api.get("/api/v1/users/me", userToken))).isZero();
    }

    private Map<String, Object> loginAsPlatformAdmin() {
        Map<String, Object> first = api.login(SEED_PHONE, ApiSupport.SEED_PASSWORD);
        api.put("/api/v1/users/me/password", Map.of(
                "oldPassword", ApiSupport.SEED_PASSWORD, "newPassword", NEW_PASSWORD), token(first));
        return api.login(SEED_PHONE, NEW_PASSWORD);
    }

    private long stationId(String code) {
        return jdbc.queryForObject("SELECT id FROM station WHERE station_code = ?", Long.class, code);
    }

    private boolean waitForDeniedAudit(String uri) throws InterruptedException {
        long deadline = System.currentTimeMillis() + 3000;
        while (System.currentTimeMillis() < deadline) {
            Integer count = jdbc.queryForObject("SELECT COUNT(*) FROM audit_log WHERE result = 'DENIED' "
                    + "AND error_code = 2001 AND request_uri = ?", Integer.class, uri);
            if (count != null && count > 0) {
                return true;
            }
            Thread.sleep(100);
        }
        return false;
    }
}
