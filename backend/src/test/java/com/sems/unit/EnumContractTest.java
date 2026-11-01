package com.sems.unit;

import com.sems.module.disinfect.dto.DisinfectMethod;
import com.sems.module.order.rules.OrderStatus;
import com.sems.module.order.rules.OrderTransitionRules;
import com.sems.statemachine.BagEvent;
import com.sems.statemachine.BagStatus;
import com.sems.statemachine.StockDirection;
import org.junit.jupiter.api.Test;

import java.io.IOException;
import java.io.UncheckedIOException;
import java.lang.reflect.Field;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Arrays;
import java.util.EnumSet;
import java.util.HashSet;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Collectors;

import static org.assertj.core.api.Assertions.assertThat;

/** 与基线 4.1、4.3 对照。 */
class EnumContractTest {

    @Test
    void bagStatusHasEightValuesWithBaselineFlags() {
        assertThat(BagStatus.values()).hasSize(8);
        assertThat(BagStatus.IDLE.getLabel()).isEqualTo("空闲");
        assertThat(BagStatus.IDLE.isCountedInStock()).isTrue();

        Set<BagStatus> counted = EnumSet.noneOf(BagStatus.class);
        Set<BagStatus> terminal = EnumSet.noneOf(BagStatus.class);
        for (BagStatus s : BagStatus.values()) {
            if (s.isCountedInStock()) {
                counted.add(s);
            }
            if (s.isTerminal()) {
                terminal.add(s);
            }
        }
        assertThat(counted).containsExactly(BagStatus.IDLE);
        assertThat(terminal).containsExactlyInAnyOrder(BagStatus.SCRAPPED, BagStatus.LOST);
    }

    @Test
    void bagEventHasSixteenValues() {
        assertThat(BagEvent.values()).hasSize(16);
    }

    @Test
    void stockDirectionMatchesBaseline() {
        // 基线 4.3：T01/T06/T07/T08/T15 = IN；T02/T13/T14 = OUT；其余 NONE
        Set<BagEvent> in = EnumSet.of(BagEvent.STOCK_IN, BagEvent.RECYCLE, BagEvent.RECYCLE_UNUSED, BagEvent.TRANSFER_IN);
        Set<BagEvent> out = EnumSet.of(BagEvent.BORROW, BagEvent.SCRAP, BagEvent.TRANSFER_OUT);

        for (BagEvent event : BagEvent.values()) {
            StockDirection expected = in.contains(event) ? StockDirection.IN
                    : out.contains(event) ? StockDirection.OUT
                    : StockDirection.NONE;
            assertThat(event.stockDirection()).as("方向 of %s", event).isEqualTo(expected);
        }
    }

    @Test
    void stockDirectionHasThreeValues() {
        assertThat(Arrays.stream(StockDirection.values()).map(Enum::name).collect(Collectors.toList()))
                .containsExactly("IN", "OUT", "NONE");
    }

    @Test
    void orderStatusMatchesV1CheckConstraint() {
        assertThat(sqlInList("ck_bag_order_status")).containsExactlyInAnyOrder(
                OrderStatus.PENDING_USE, OrderStatus.IN_USE, OrderStatus.RETURNING,
                OrderStatus.FINISHED, OrderStatus.CANCELLED, OrderStatus.LOST);
    }

    @Test
    void orderTypeMatchesV1CheckConstraint() {
        assertThat(sqlInList("ck_bag_order_type")).containsExactlyInAnyOrder(
                OrderStatus.TYPE_PICKUP, OrderStatus.TYPE_SEND);
    }

    @Test
    void expressCompaniesMatchV1CheckConstraint() throws Exception {
        // C-15：快递公司枚举在 OrderTransitionRules 中以私有常量维护，这里反射读取做对照
        Field field = OrderTransitionRules.class.getDeclaredField("EXPRESS_COMPANIES");
        field.setAccessible(true);
        @SuppressWarnings("unchecked")
        Set<String> companies = (Set<String>) field.get(null);

        assertThat(companies).containsExactlyInAnyOrderElementsOf(sqlInList("ck_bag_order_express"));
        assertThat(companies).hasSize(8);
    }

    @Test
    void disinfectMethodMatchesV1CheckConstraint() {
        // C-16：消毒方法
        assertThat(Arrays.stream(DisinfectMethod.values()).map(Enum::name).collect(Collectors.toSet()))
                .isEqualTo(sqlInList("ck_disinfect_method"));
    }

    @Test
    void bagStatusMatchesV1CheckConstraint() {
        assertThat(Arrays.stream(BagStatus.values()).map(Enum::name).collect(Collectors.toSet()))
                .isEqualTo(sqlInList("ck_bag_status"));
        assertThat(sqlInList("ck_btl_to_status")).isEqualTo(sqlInList("ck_bag_status"));
    }

    @Test
    void bagEventAndDirectionMatchV1CheckConstraints() {
        assertThat(Arrays.stream(BagEvent.values()).map(Enum::name).collect(Collectors.toSet()))
                .isEqualTo(sqlInList("ck_btl_event"));
        assertThat(Arrays.stream(StockDirection.values()).map(Enum::name).collect(Collectors.toSet()))
                .isEqualTo(sqlInList("ck_btl_direction"));
    }

    /** 解析 V1 脚本中某个 CHECK 约束 "col IN (...)" 的字面量集合。 */
    private static Set<String> sqlInList(String constraint) {
        try {
            String sql = Files.readString(Path.of("..", "deploy", "sql", "V1__init_schema.sql"),
                    StandardCharsets.UTF_8);
            Matcher block = Pattern.compile("CONSTRAINT\\s+" + constraint + "\\s+CHECK\\s*\\(\\w+\\s+IN\\s*\\(([^)]*)\\)",
                    Pattern.DOTALL).matcher(sql);
            assertThat(block.find()).as("V1 中存在约束 %s", constraint).isTrue();
            Matcher literal = Pattern.compile("'([A-Z_]+)'").matcher(block.group(1));
            Set<String> values = new HashSet<>();
            while (literal.find()) {
                values.add(literal.group(1));
            }
            return values;
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }
}
