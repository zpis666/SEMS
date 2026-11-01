package com.sems.unit.inventory;

import com.sems.module.bag.entity.Bag;
import com.sems.module.inventory.dto.InventoryDiff;
import com.sems.module.inventory.dto.InventoryDiff.ExtraItem;
import com.sems.module.inventory.dto.InventoryDiff.MissingItem;
import com.sems.module.inventory.service.InventoryService;
import com.sems.statemachine.BagStatus;
import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.Map;
import java.util.Set;

import static org.assertj.core.api.Assertions.assertThat;

/** 盘点差异计算：盘亏、盘盈（他站、非 IDLE、不存在）（SDS 5.3.4）。 */
class InventoryServiceTest {

    private static Bag bag(String code, BagStatus status, long stationId) {
        Bag b = new Bag();
        b.setBagCode(code);
        b.setStatus(status);
        b.setStationId(stationId);
        return b;
    }

    @Test
    void missingIsBookNotScanned() {
        InventoryDiff diff = InventoryService.diff(
                Set.of("A", "B", "C"), List.of("A", "B"), Map.of());

        assertThat(diff.missing()).containsExactly(new MissingItem("C"));
        assertThat(diff.extra()).isEmpty();
    }

    @Test
    void extraCarriesStatusAndStationFromDatabase() {
        InventoryDiff diff = InventoryService.diff(
                Set.of("A"),
                List.of("A", "X", "D"),
                Map.of("X", bag("X", BagStatus.IDLE, 9L), "D", bag("D", BagStatus.DELIVERING, 7L)));

        assertThat(diff.missing()).isEmpty();
        assertThat(diff.extra()).containsExactly(
                new ExtraItem("X", "IDLE", 9L),
                new ExtraItem("D", "DELIVERING", 7L));
    }

    @Test
    void unknownCodeIsNotFoundWithoutStation() {
        InventoryDiff diff = InventoryService.diff(Set.of(), List.of("Y"), Map.of());

        assertThat(diff.extra()).containsExactly(new ExtraItem("Y", InventoryService.NOT_FOUND, null));
    }

    @Test
    void mixedDifferencesAreAllReported() {
        InventoryDiff diff = InventoryService.diff(
                Set.of("A", "B", "C"),
                List.of("A", "B", "X", "Y"),
                Map.of("X", bag("X", BagStatus.IDLE, 9L)));

        assertThat(diff.missing()).containsExactly(new MissingItem("C"));
        assertThat(diff.extra()).containsExactly(
                new ExtraItem("X", "IDLE", 9L),
                new ExtraItem("Y", InventoryService.NOT_FOUND, null));
    }
}
