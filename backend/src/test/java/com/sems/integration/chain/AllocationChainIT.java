package com.sems.integration.chain;

import com.sems.security.Role;
import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.Map;
import java.util.UUID;

import static com.sems.integration.chain.ChainFixture.code;
import static com.sems.integration.chain.ChainFixture.data;
import static com.sems.integration.chain.ChainFixture.orderNo;
import static org.assertj.core.api.Assertions.assertThat;

/**
 * 调拨主链：平台建档（T00，经接口）→ 源站入库（T01）→ 调拨出库（T14）→ 目标站核收（T15）→
 * 目标站用户取袋（T02）。验证库存随出入库迁移，且调拨单收尾为 COMPLETED。
 */
class AllocationChainIT extends P4bIT {

    @Test
    void bagCreatedAtSourceIsTransferredAndBorrowedAtTarget() {
        long from = f.station("ENABLED");
        long to = f.station("ENABLED");
        String platformToken = f.token(f.user(Role.PLATFORM_ADMIN, null));
        String fromToken = f.token(f.user(Role.STATION_ADMIN, from));
        String toToken = f.token(f.user(Role.STATION_ADMIN, to));
        String userToken = f.token(f.user(Role.USER, null));
        redis.opsForValue().set(stockKey(from), "0");
        redis.opsForValue().set(stockKey(to), "0");

        Map<String, Object> created = f.post("/api/v1/bags/batch",
                Map.of("stationId", from, "spec", "S", "count", 1), platformToken);
        assertThat(code(created)).isZero();
        @SuppressWarnings("unchecked")
        List<String> codes = (List<String>) data(created).get("bagCodes");
        String bag = codes.get(0);
        assertThat(f.status(bag)).isEqualTo("PENDING_IN");

        assertThat(code(f.post("/api/v1/bags/stock-in", Map.of("bagCodes", List.of(bag)), fromToken))).isZero();
        assertThat(redisStock(from)).isEqualTo("1");

        Map<String, Object> allocation = f.post("/api/v1/allocations",
                Map.of("fromStationId", from, "toStationId", to, "plannedCount", 1), platformToken);
        assertThat(code(allocation)).isZero();
        long allocationId = ((Number) data(allocation).get("id")).longValue();

        Map<String, Object> dispatch = f.post("/api/v1/allocations/" + allocationId + "/dispatch",
                Map.of("bagCodes", List.of(bag), "finish", true), fromToken);
        assertThat(code(dispatch)).isZero();
        assertThat(f.status(bag)).isEqualTo("TRANSFERRING");
        assertThat(redisStock(from)).isEqualTo("0");

        Map<String, Object> receive = f.post("/api/v1/allocations/" + allocationId + "/receive",
                Map.of("bagCodes", List.of(bag)), toToken);
        assertThat(code(receive)).isZero();
        assertThat(f.status(bag)).isEqualTo("IDLE");
        assertThat(f.stationOf(bag)).isEqualTo(to);
        assertThat(redisStock(to)).isEqualTo("1");
        assertThat(redisStock(from)).isEqualTo("0");

        Map<String, Object> borrow = f.post("/api/v1/orders", Map.of("bagCode", bag, "orderType", "PICKUP",
                "clientRequestId", UUID.randomUUID().toString()), userToken);
        assertThat(code(borrow)).isZero();
        assertThat(f.status(bag)).isEqualTo("DELIVERING");
        assertThat(redisStock(to)).isEqualTo("0");

        Map<String, Object> detail = f.get("/api/v1/allocations/" + allocationId, platformToken);
        assertThat(((Map<?, ?>) data(detail).get("order")).get("status")).isEqualTo("COMPLETED");
        assertThat(orderNo(borrow)).startsWith("OD");

        assertThat(f.transferLog(bag)).extracting(m -> m.get("event")).containsExactly(
                "CREATE", "STOCK_IN", "TRANSFER_OUT", "TRANSFER_IN", "BORROW");
    }
}
