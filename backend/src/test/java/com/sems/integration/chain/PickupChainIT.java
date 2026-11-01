package com.sems.integration.chain;

import com.sems.security.Role;
import com.sems.statemachine.BagStatus;
import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.Map;
import java.util.UUID;

import static com.sems.integration.chain.ChainFixture.code;
import static com.sems.integration.chain.ChainFixture.data;
import static com.sems.integration.chain.ChainFixture.orderNo;
import static org.assertj.core.api.Assertions.assertThat;

/**
 * 取件主链（基线 4.3 / SDS 12）：入库 T01 → 取袋 T02 → 启用 T04 → 申报 T05 → 回收 T06 → 消毒合格 T09。
 * 袋回到 IDLE，订单 FINISHED，use_count=1，站点库存回到取袋前的值。
 * 流转日志由本用例的 6 次转移产生（袋由夹具直接写入 PENDING_IN，不经建档，因此无 T00 记录）。
 */
class PickupChainIT extends P4bIT {

    @Test
    void pickupChainReturnsBagToIdleAndRestoresStock() {
        long station = f.station("ENABLED");
        long admin = f.user(Role.STATION_ADMIN, station);
        String adminToken = f.token(admin);
        String userToken = f.token(f.user(Role.USER, null));
        String bag = f.bag(station, BagStatus.PENDING_IN);
        redis.opsForValue().set(stockKey(station), "0");

        assertThat(code(f.post("/api/v1/bags/stock-in", Map.of("bagCodes", List.of(bag)), adminToken))).isZero();
        assertThat(f.status(bag)).isEqualTo("IDLE");
        assertThat(redisStock(station)).isEqualTo("1");

        Map<String, Object> borrow = f.post("/api/v1/orders", Map.of("bagCode", bag, "orderType", "PICKUP",
                "clientRequestId", UUID.randomUUID().toString()), userToken);
        assertThat(code(borrow)).isZero();
        String orderNo = orderNo(borrow);
        assertThat(f.status(bag)).isEqualTo("DELIVERING");
        assertThat(redisStock(station)).isEqualTo("0");

        assertThat(code(f.post("/api/v1/orders/" + orderNo + "/start",
                Map.of("pickupCodes", "A1,B2", "parcelCount", 2), userToken))).isZero();
        assertThat(code(f.post("/api/v1/orders/" + orderNo + "/return",
                Map.of("returnStationId", station), userToken))).isZero();

        Map<String, Object> recycle = f.post("/api/v1/recycles", Map.of("bagCodes", List.of(bag)), adminToken);
        assertThat(code(recycle)).isZero();
        assertThat(data(recycle).get("success")).isEqualTo(1);
        assertThat(f.status(bag)).isEqualTo("RECYCLING");

        Map<String, Object> disinfect = f.post("/api/v1/disinfections", Map.of("method", "UV",
                "items", List.of(Map.of("bagCode", bag, "result", "PASS"))), adminToken);
        assertThat(code(disinfect)).isZero();

        assertThat(f.status(bag)).isEqualTo("IDLE");
        assertThat(f.stationOf(bag)).isEqualTo(station);
        assertThat(f.useCount(bag)).isEqualTo(1);
        assertThat(f.idleCount(station)).isEqualTo(1);
        assertThat(redisStock(station)).isEqualTo("1");

        Map<String, Object> detail = data(f.get("/api/v1/orders/" + orderNo, userToken));
        assertThat(((Map<?, ?>) detail.get("order")).get("status")).isEqualTo("FINISHED");

        List<Map<String, Object>> log = f.transferLog(bag);
        assertThat(log).extracting(m -> m.get("event")).containsExactly(
                "STOCK_IN", "BORROW", "START_USE", "DECLARE_RETURN", "RECYCLE", "DISINFECT_PASS");
        assertThat(log).extracting(m -> m.get("stock_direction")).containsExactly(
                "IN", "OUT", "NONE", "NONE", "IN", "NONE");
    }
}
