package com.sems.integration.p3c;

import com.sems.security.Role;
import com.sems.statemachine.BagStatus;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;

import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

/** 调拨全流程 T14、T15、T17 与收尾（A44~A50）。 */
class AllocationIT extends P3cIT {

    /** 详情响应为 {order, items}，单据头在 order 下。 */
    @SuppressWarnings("unchecked")
    private static Map<String, Object> order(Map<String, Object> detailBody) {
        return (Map<String, Object>) P3cFixture.data(detailBody).get("order");
    }

    private Map<String, Object> dispatch(long allocationId, Map<String, Object> body, String token) {
        return f.post("/api/v1/allocations/" + allocationId + "/dispatch", body, token);
    }

    /** 保留 HTTP 状态码的出库调用。 */
    @SuppressWarnings("rawtypes")
    private ResponseEntity<Map> dispatchRaw(long allocationId, Map<String, Object> body, String token) {
        HttpHeaders headers = new HttpHeaders();
        headers.setContentType(MediaType.APPLICATION_JSON);
        headers.setBearerAuth(token);
        return rest.exchange("/api/v1/allocations/" + allocationId + "/dispatch", HttpMethod.POST,
                new HttpEntity<>(body, headers), Map.class);
    }

    @Test
    void transferFlowWithLostBagCompletesOrder() {
        long from = f.station("ENABLED");
        long to = f.station("ENABLED");
        long platform = f.user(Role.PLATFORM_ADMIN, null);
        String platformToken = f.token(platform);
        String fromToken = f.token(f.user(Role.STATION_ADMIN, from));
        String toToken = f.token(f.user(Role.STATION_ADMIN, to));
        String b1 = f.bag(from, BagStatus.IDLE, 0, 50);
        String b2 = f.bag(from, BagStatus.IDLE, 0, 50);
        String b3 = f.bag(from, BagStatus.IDLE, 0, 50);
        String b4 = f.bag(from, BagStatus.IDLE, 0, 50);

        Map<String, Object> created = f.post("/api/v1/allocations",
                Map.of("fromStationId", from, "toStationId", to, "plannedCount", 2), platformToken);
        assertThat(P3cFixture.code(created)).isZero();
        long id = P3cFixture.id(created);
        assertThat(P3cFixture.data(created).get("status")).isEqualTo("CREATED");

        Map<String, Object> first = dispatch(id, Map.of("bagCodes", List.of(b1), "finish", false), fromToken);
        assertThat(P3cFixture.data(first).get("success")).isEqualTo(1);
        assertThat(f.status(b1)).isEqualTo("TRANSFERRING");

        Map<String, Object> second = dispatch(id, Map.of("bagCodes", List.of(b2, b3), "finish", false), fromToken);
        assertThat(P3cFixture.items(second).get(0).get("code")).isEqualTo(0);
        assertThat(P3cFixture.items(second).get(1).get("code")).isEqualTo(4008);
        assertThat(f.status(b3)).isEqualTo("IDLE");

        // 核收站管对出库站的调拨单出库：整单在服务层先校验出库站（D-SEC-02），整请求 403、2002，不逐袋返回
        ResponseEntity<Map> wrongStation = dispatchRaw(id, Map.of("bagCodes", List.of(b4), "finish", false), toToken);
        assertThat(wrongStation.getStatusCode().value()).isEqualTo(403);
        assertThat(P3cFixture.code(wrongStation.getBody())).isEqualTo(2002);
        assertThat(f.status(b4)).isEqualTo("IDLE");

        Map<String, Object> finish = dispatch(id, Map.of("bagCodes", List.of(), "finish", true), fromToken);
        assertThat(P3cFixture.code(finish)).isZero();
        Map<String, Object> afterFinish = order(f.get("/api/v1/allocations/" + id, platformToken));
        assertThat(afterFinish.get("status")).isEqualTo("IN_TRANSIT");
        assertThat(afterFinish.get("dispatchFinished")).isEqualTo(true);

        Map<String, Object> received = f.post("/api/v1/allocations/" + id + "/receive",
                Map.of("bagCodes", List.of(b1)), toToken);
        assertThat(P3cFixture.items(received).get(0).get("code")).isEqualTo(0);
        assertThat(f.status(b1)).isEqualTo("IDLE");
        assertThat(f.stationOf(b1)).isEqualTo(to);
        assertThat(order(f.get("/api/v1/allocations/" + id, platformToken)).get("status"))
                .isEqualTo("IN_TRANSIT");

        Map<String, Object> tooEarly = f.post("/api/v1/allocations/" + id + "/lost",
                Map.of("bagCodes", List.of(b2)), platformToken);
        assertThat(P3cFixture.items(tooEarly).get(0).get("code")).isEqualTo(4010);

        jdbc.update("UPDATE allocation_detail SET shipped_at = shipped_at - INTERVAL 73 HOUR WHERE bag_code = ?", b2);
        Map<String, Object> lost = f.post("/api/v1/allocations/" + id + "/lost",
                Map.of("bagCodes", List.of(b2)), platformToken);
        assertThat(P3cFixture.items(lost).get(0).get("code")).isEqualTo(0);
        assertThat(f.status(b2)).isEqualTo("LOST");

        Map<String, Object> done = order(f.get("/api/v1/allocations/" + id, platformToken));
        assertThat(done.get("status")).isEqualTo("COMPLETED");
    }

    @Test
    void cancelWithShippedDetailIsRejected() {
        long from = f.station("ENABLED");
        long to = f.station("ENABLED");
        String platformToken = f.token(f.user(Role.PLATFORM_ADMIN, null));
        String fromToken = f.token(f.user(Role.STATION_ADMIN, from));
        String bag = f.bag(from, BagStatus.IDLE, 0, 50);
        long id = P3cFixture.id(f.post("/api/v1/allocations",
                Map.of("fromStationId", from, "toStationId", to, "plannedCount", 1), platformToken));
        dispatch(id, Map.of("bagCodes", List.of(bag), "finish", false), fromToken);

        Map<String, Object> body = f.post("/api/v1/allocations/" + id + "/cancel", Map.of(), platformToken);

        assertThat(P3cFixture.code(body)).isEqualTo(4008);
    }

    @Test
    void createWithDisabledStationIsRejected() {
        long from = f.station("ENABLED");
        long disabled = f.station("DISABLED");
        String platformToken = f.token(f.user(Role.PLATFORM_ADMIN, null));

        Map<String, Object> body = f.post("/api/v1/allocations",
                Map.of("fromStationId", from, "toStationId", disabled, "plannedCount", 1), platformToken);

        assertThat(P3cFixture.code(body)).isEqualTo(4009);
    }

    @Test
    void detailOfUninvolvedStationIsDeniedWithCode2002() {
        long from = f.station("ENABLED");
        long to = f.station("ENABLED");
        long third = f.station("ENABLED");
        String platformToken = f.token(f.user(Role.PLATFORM_ADMIN, null));
        long id = P3cFixture.id(f.post("/api/v1/allocations",
                Map.of("fromStationId", from, "toStationId", to, "plannedCount", 1), platformToken));

        Map<String, Object> body = f.get("/api/v1/allocations/" + id, f.token(f.user(Role.STATION_ADMIN, third)));

        assertThat(P3cFixture.code(body)).isEqualTo(2002);
    }
}
