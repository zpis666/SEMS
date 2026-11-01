package com.sems.integration.security;

import com.sems.integration.chain.ChainFixture;
import com.sems.integration.chain.P4bIT;
import com.sems.security.Role;
import com.sems.statemachine.BagStatus;
import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.Map;
import java.util.UUID;

import static com.sems.integration.chain.ChainFixture.code;
import static com.sems.integration.chain.ChainFixture.data;
import static org.assertj.core.api.Assertions.assertThat;

/**
 * 越权（基线 10 章）：垂直越权 2001，水平越权 2002；均写 DENIED 审计。
 * 批量接口的越权按袋返回条目（BatchItem.code），不改变外层 code=0。
 */
class AccessControlIT extends P4bIT {

    @Test
    void userIsDeniedPlatformEndpointsWith2001() {
        String userToken = f.token(f.user(Role.USER, null));

        int before = deniedAudit(2001, "/api/v1/audit-logs");
        assertThat(code(f.get("/api/v1/audit-logs", userToken))).isEqualTo(2001);
        assertThat(code(f.post("/api/v1/stations", Map.of("stationCode", "X", "name", "x", "address", "x",
                "warnThreshold", 0), userToken))).isEqualTo(2001);
        assertThat(code(f.post("/api/v1/users", Map.of("phone", "13900000000", "nickname", "x",
                "role", "PLATFORM_ADMIN"), userToken))).isEqualTo(2001);
        assertThat(ChainFixture.await(() -> deniedAudit(2001, "/api/v1/audit-logs") > before, 5_000)).isTrue();
    }

    @Test
    void stationAdminCannotOperateBagOfAnotherStationWith2002() {
        long stationA = f.station("ENABLED");
        long stationB = f.station("ENABLED");
        String adminA = f.token(f.user(Role.STATION_ADMIN, stationA));
        String bagB = f.bag(stationB, BagStatus.IDLE);
        String pendingB = f.bag(stationB, BagStatus.PENDING_IN);

        int before = deniedAudit(2002, "/api/v1/bags/" + bagB + "/repair");
        assertThat(code(f.post("/api/v1/bags/" + bagB + "/repair", Map.of("description", "破损"), adminA)))
                .isEqualTo(2002);
        assertThat(ChainFixture.await(() -> deniedAudit(2002, "/api/v1/bags/" + bagB + "/repair") > before, 5_000))
                .isTrue();
        assertThat(f.status(bagB)).isEqualTo("IDLE");
        assertThat(f.stationOf(bagB)).isEqualTo(stationB);

        assertThat(batchItemCode(f.post("/api/v1/bags/stock-in", Map.of("bagCodes", List.of(pendingB)), adminA),
                pendingB)).isEqualTo(2002);
        assertThat(f.status(pendingB)).isEqualTo("PENDING_IN");

        String recyclingB = f.bag(stationB, BagStatus.RECYCLING);
        assertThat(batchItemCode(f.post("/api/v1/disinfections", Map.of("method", "UV", "items",
                List.of(Map.of("bagCode", recyclingB, "result", "PASS"))), adminA), recyclingB)).isEqualTo(2002);
        assertThat(f.status(recyclingB)).isEqualTo("RECYCLING");

        String borrowedB = f.bag(stationB, BagStatus.IDLE);
        String user = f.token(f.user(Role.USER, null));
        assertThat(code(f.post("/api/v1/orders", Map.of("bagCode", borrowedB, "orderType", "PICKUP",
                "clientRequestId", UUID.randomUUID().toString()), user))).isZero();
        // 基线 4.3 T06/T07：回收由确认站执行，跨站投放允许，因此他站站管回收本站袋不属于越权
        assertThat(batchItemCode(f.post("/api/v1/recycles", Map.of("bagCodes", List.of(borrowedB)), adminA),
                borrowedB)).isZero();
        assertThat(f.status(borrowedB)).isEqualTo("IDLE");
        assertThat(f.stationOf(borrowedB)).isEqualTo(stationA);
    }

    @Test
    void userCannotCancelAnotherUsersOrderWith2002() {
        long station = f.station("ENABLED");
        String owner = f.token(f.user(Role.USER, null));
        String intruder = f.token(f.user(Role.USER, null));
        String bag = f.bag(station, BagStatus.IDLE);
        Map<String, Object> borrow = f.post("/api/v1/orders", Map.of("bagCode", bag, "orderType", "PICKUP",
                "clientRequestId", UUID.randomUUID().toString()), owner);
        assertThat(code(borrow)).isZero();
        String orderNo = (String) data(borrow).get("orderNo");

        assertThat(code(f.post("/api/v1/orders/" + orderNo + "/cancel", Map.of(), intruder))).isEqualTo(2002);
        assertThat(f.status(bag)).isEqualTo("DELIVERING");
        assertThat(code(f.post("/api/v1/orders/" + orderNo + "/cancel", Map.of(), owner))).isZero();
        assertThat(f.status(bag)).isEqualTo("IDLE");
    }

    /** 批量接口：返回指定袋码条目的业务码。 */
    @SuppressWarnings("unchecked")
    private static int batchItemCode(Map<String, Object> body, String bagCode) {
        assertThat(code(body)).isZero();
        List<Map<String, Object>> items = (List<Map<String, Object>>) data(body).get("items");
        return items.stream()
                .filter(item -> bagCode.equals(item.get("bagCode")))
                .findFirst()
                .map(item -> (Integer) item.get("code"))
                .orElseThrow();
    }
}
