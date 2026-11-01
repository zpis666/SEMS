package com.sems.integration.security;

import com.sems.integration.chain.P4bIT;
import com.sems.security.Role;
import com.sems.statemachine.BagStatus;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;

import java.util.Map;
import java.util.UUID;

import static com.sems.integration.chain.ChainFixture.code;
import static com.sems.integration.chain.ChainFixture.data;
import static org.assertj.core.api.Assertions.assertThat;

/**
 * SQL 注入（基线 10 章）：排序字段白名单（非法 orderBy → 3001）、筛选值以参数绑定传入（注入串按字面量匹配，返回空结果）、
 * 袋码格式校验（非法袋码 → 3001）。每个用例结束后确认 bag 表仍可查询。
 * 注入串经 URI 模板变量传入，避免被 HTTP 客户端二次解释。
 */
class InjectionIT extends P4bIT {

    @Test
    void orderByOutsideWhitelistIsRejectedWith3001AndTableSurvives() {
        String platform = f.token(f.user(Role.PLATFORM_ADMIN, null));

        assertThat(code(getWithVariable("/api/v1/bags?orderBy={v}", platform, "created_at;DROP TABLE bag")))
                .isEqualTo(3001);
        assertThat(code(getWithVariable("/api/v1/bags?orderBy={v}", platform, "created_at,asc;SELECT 1")))
                .isEqualTo(3001);
        assertThat(tableSurvives("bag")).isTrue();
    }

    @Test
    void injectionPayloadInFilterIsTreatedAsLiteralValue() {
        String platform = f.token(f.user(Role.PLATFORM_ADMIN, null));
        long station = f.station("ENABLED");
        f.bag(station, BagStatus.IDLE);
        int bagsBefore = f.count("SELECT COUNT(*) FROM bag");

        Map<String, Object> byBagCode = getWithVariable("/api/v1/bags?bagCode={v}", platform, "' OR 1=1 --");
        assertThat(code(byBagCode)).isZero();
        assertThat(data(byBagCode).get("total")).isEqualTo(0);

        Map<String, Object> byOrderNo = getWithVariable("/api/v1/orders?orderNo={v}", platform,
                "x' UNION SELECT id FROM sys_user -- ");
        assertThat(code(byOrderNo)).isZero();
        assertThat(data(byOrderNo).get("total")).isEqualTo(0);

        Map<String, Object> byBatch = getWithVariable("/api/v1/bags?batchNo={v}", platform, "' OR '1'='1");
        assertThat(code(byBatch)).isZero();
        assertThat(data(byBatch).get("total")).isEqualTo(0);

        assertThat(f.count("SELECT COUNT(*) FROM bag")).isEqualTo(bagsBefore);
        assertThat(tableSurvives("bag")).isTrue();
    }

    @Test
    void injectionInBagCodeIsRejectedBeforeQuerying() {
        String user = f.token(f.user(Role.USER, null));

        Map<String, Object> body = f.post("/api/v1/orders", Map.of("bagCode", "' OR 1=1 --",
                "orderType", "PICKUP", "clientRequestId", UUID.randomUUID().toString()), user);
        assertThat(code(body)).isEqualTo(3001);
        assertThat(tableSurvives("bag_order")).isTrue();
    }

    private boolean tableSurvives(String table) {
        Integer n = jdbc.queryForObject("SELECT COUNT(*) FROM " + table, Integer.class);
        return n != null && n >= 0;
    }

    /** 以 URI 模板变量发送 GET，变量由 RestTemplate 统一编码。 */
    @SuppressWarnings("unchecked")
    private Map<String, Object> getWithVariable(String template, String token, String value) {
        HttpHeaders headers = new HttpHeaders();
        headers.setContentType(MediaType.APPLICATION_JSON);
        headers.setBearerAuth(token);
        ResponseEntity<Map> response = rest.exchange(template, HttpMethod.GET,
                new HttpEntity<>(headers), Map.class, value);
        return response.getBody();
    }
}
