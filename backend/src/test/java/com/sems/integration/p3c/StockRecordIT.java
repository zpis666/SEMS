package com.sems.integration.p3c;

import com.sems.security.Role;
import com.sems.statemachine.BagStatus;
import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

/** 出入库流水（A51）：方向、事件、袋码、时间筛选，站管强制本站，NONE 不出现。 */
class StockRecordIT extends P3cIT {

    @SuppressWarnings("unchecked")
    private static List<Map<String, Object>> records(Map<String, Object> body) {
        return (List<Map<String, Object>>) P3cFixture.data(body).get("records");
    }

    @Test
    void transferFlowAppearsAsOutAndInWhileDisinfectDoesNotAppear() {
        long from = f.station("ENABLED");
        long to = f.station("ENABLED");
        String platformToken = f.token(f.user(Role.PLATFORM_ADMIN, null));
        String fromToken = f.token(f.user(Role.STATION_ADMIN, from));
        String toToken = f.token(f.user(Role.STATION_ADMIN, to));
        String moved = f.bag(from, BagStatus.IDLE, 0, 50);
        String cleaned = f.bag(to, BagStatus.RECYCLING, 1, 50);

        long id = P3cFixture.id(f.post("/api/v1/allocations",
                Map.of("fromStationId", from, "toStationId", to, "plannedCount", 1), platformToken));
        f.post("/api/v1/allocations/" + id + "/dispatch",
                Map.of("bagCodes", List.of(moved), "finish", false), fromToken);
        f.post("/api/v1/allocations/" + id + "/receive", Map.of("bagCodes", List.of(moved)), toToken);
        f.post("/api/v1/disinfections", Map.of("method", "UV",
                "items", List.of(Map.of("bagCode", cleaned, "result", "PASS"))), toToken);

        Map<String, Object> all = f.get("/api/v1/stock-records?bagCode=" + moved, platformToken);
        assertThat(P3cFixture.data(all).get("total")).isEqualTo(2);
        assertThat(records(all).get(0).get("event")).isEqualTo("TRANSFER_IN");

        Map<String, Object> outOnly = f.get("/api/v1/stock-records?bagCode=" + moved + "&direction=OUT", platformToken);
        assertThat(P3cFixture.data(outOnly).get("total")).isEqualTo(1);
        assertThat(records(outOnly).get(0).get("event")).isEqualTo("TRANSFER_OUT");

        Map<String, Object> inOnly = f.get("/api/v1/stock-records?event=TRANSFER_IN&bagCode=" + moved, platformToken);
        assertThat(P3cFixture.data(inOnly).get("total")).isEqualTo(1);

        Map<String, Object> noneLeak = f.get("/api/v1/stock-records?bagCode=" + cleaned, platformToken);
        assertThat(P3cFixture.data(noneLeak).get("total")).isEqualTo(0);

        Map<String, Object> future = f.get("/api/v1/stock-records?bagCode=" + moved
                + "&beginTime=2099-01-01T00:00:00", platformToken);
        assertThat(P3cFixture.data(future).get("total")).isEqualTo(0);
        Map<String, Object> past = f.get("/api/v1/stock-records?bagCode=" + moved
                + "&endTime=2000-01-01T00:00:00", platformToken);
        assertThat(P3cFixture.data(past).get("total")).isEqualTo(0);

        Map<String, Object> forced = f.get("/api/v1/stock-records?bagCode=" + moved + "&stationId=" + to, fromToken);
        assertThat(P3cFixture.data(forced).get("total")).isEqualTo(1);
        assertThat(records(forced).get(0).get("stationId")).isEqualTo((int) from);
    }

    @Test
    void directionNoneIsParamInvalid() {
        String platformToken = f.token(f.user(Role.PLATFORM_ADMIN, null));

        Map<String, Object> body = f.get("/api/v1/stock-records?direction=NONE", platformToken);

        assertThat(P3cFixture.code(body)).isEqualTo(3001);
    }
}
