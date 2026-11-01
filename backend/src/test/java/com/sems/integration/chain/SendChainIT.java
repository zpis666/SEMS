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
 * 寄件主链：寄件取袋 → 启用登记（运单、收件人掩码）→ 直投回收（IN_USE 直接 T06）→
 * 消毒不合格 T10（生成 OPEN 维修）→ 修复 T12 → 再消毒合格 T09 → IDLE。
 */
class SendChainIT extends P4bIT {

    @Test
    void sendChainRepairsBagAndReturnsItToIdle() {
        long station = f.station("ENABLED");
        String adminToken = f.token(f.user(Role.STATION_ADMIN, station));
        String userToken = f.token(f.user(Role.USER, null));
        String bag = f.bag(station, BagStatus.PENDING_IN);
        redis.opsForValue().set(stockKey(station), "0");

        assertThat(code(f.post("/api/v1/bags/stock-in", Map.of("bagCodes", List.of(bag)), adminToken))).isZero();

        Map<String, Object> borrow = f.post("/api/v1/orders", Map.of("bagCode", bag, "orderType", "SEND",
                "clientRequestId", UUID.randomUUID().toString()), userToken);
        assertThat(code(borrow)).isZero();
        String orderNo = orderNo(borrow);

        String trackingNo = "SF" + UUID.randomUUID().toString().replace("-", "").substring(0, 12).toUpperCase();
        assertThat(code(f.post("/api/v1/orders/" + orderNo + "/start", Map.of(
                "expressCompany", "SF",
                "trackingNo", trackingNo,
                "recipientName", "张三",
                "recipientPhone", "13800138000"), userToken))).isZero();
        assertThat(jdbc.queryForObject("SELECT recipient_phone_mask FROM bag_order WHERE order_no = ?",
                String.class, orderNo)).isEqualTo("138****8000");

        assertThat(code(f.post("/api/v1/recycles", Map.of("bagCodes", List.of(bag)), adminToken))).isZero();
        assertThat(f.status(bag)).isEqualTo("RECYCLING");

        assertThat(code(f.post("/api/v1/disinfections", Map.of("method", "SPRAY", "items",
                List.of(Map.of("bagCode", bag, "result", "FAIL", "defectDesc", "外壳破损"))), adminToken))).isZero();
        assertThat(f.status(bag)).isEqualTo("REPAIRING");
        assertThat(openRepairs(bag)).isEqualTo(1);

        assertThat(code(f.post("/api/v1/bags/" + bag + "/repair-complete", Map.of("remark", "已更换外壳"),
                adminToken))).isZero();
        assertThat(f.status(bag)).isEqualTo("RECYCLING");
        assertThat(openRepairs(bag)).isZero();

        assertThat(code(f.post("/api/v1/disinfections", Map.of("method", "HEAT", "items",
                List.of(Map.of("bagCode", bag, "result", "PASS"))), adminToken))).isZero();

        assertThat(f.status(bag)).isEqualTo("IDLE");
        assertThat(f.idleCount(station)).isEqualTo(1);
        assertThat(redisStock(station)).isEqualTo("1");
        assertThat(f.useCount(bag)).isEqualTo(1);

        assertThat(f.transferLog(bag)).extracting(m -> m.get("event")).containsExactly(
                "STOCK_IN", "BORROW", "START_USE", "RECYCLE", "DISINFECT_FAIL", "REPAIR_DONE", "DISINFECT_PASS");
    }

    private int openRepairs(String bagCode) {
        return f.count("SELECT COUNT(*) FROM maintenance_record mr JOIN bag b ON b.id = mr.bag_id "
                + "WHERE b.bag_code = ? AND mr.status = 'OPEN'", bagCode);
    }
}
