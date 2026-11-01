package com.sems.unit.disinfect;

import com.sems.common.BizException;
import com.sems.common.ErrorCode;
import com.sems.module.disinfect.dto.DisinfectMethod;
import com.sems.module.disinfect.dto.DisinfectPayload;
import com.sems.module.disinfect.dto.DisinfectResult;
import com.sems.module.disinfect.entity.DisinfectRecord;
import com.sems.module.disinfect.mapper.DisinfectRecordMapper;
import com.sems.module.disinfect.rule.DisinfectTransitionRules;
import com.sems.module.maintenance.entity.MaintenanceRecord;
import com.sems.module.maintenance.mapper.MaintenanceRecordMapper;
import com.sems.push.PushMessage;
import com.sems.security.DataScopeChecker;
import com.sems.security.Role;
import com.sems.stock.StockAdjust;
import com.sems.statemachine.BagSnapshot;
import com.sems.statemachine.BagStatus;
import com.sems.statemachine.Operator;
import com.sems.statemachine.TransitionContext;
import com.sems.statemachine.TransitionRule;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;

import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;

import static java.util.function.Function.identity;
import static java.util.stream.Collectors.toMap;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;

/** T09、T10 的守卫码、action 写入与库存/推送（基线 4.3，SDS 5.4.5）。 */
class DisinfectRulesTest {

    private static final LocalDateTime NOW = LocalDateTime.of(2026, 11, 1, 10, 0);
    private static final Operator STATION_ADMIN = new Operator(10L, Role.STATION_ADMIN, 7L);
    private static final String BATCH = "DS202611010001";

    private final DataScopeChecker scope = mock(DataScopeChecker.class);
    private final DisinfectRecordMapper disinfectMapper = mock(DisinfectRecordMapper.class);
    private final MaintenanceRecordMapper maintenanceMapper = mock(MaintenanceRecordMapper.class);
    private final Map<String, TransitionRule> rules = new DisinfectTransitionRules(scope, disinfectMapper,
            maintenanceMapper).rules().stream().collect(toMap(TransitionRule::getId, identity()));

    private static BagSnapshot bag(int useCount) {
        return new BagSnapshot(100L, "SJB-S-2611-00001-0", "S", 7L, BagStatus.RECYCLING, useCount, 50, 3, "BB1");
    }

    private static TransitionContext ctx(TransitionRule rule, BagSnapshot bag, DisinfectPayload payload) {
        return new TransitionContext(bag, rule.getEvent(), rule, STATION_ADMIN, payload, NOW);
    }

    private static DisinfectPayload pass() {
        return new DisinfectPayload(BATCH, DisinfectMethod.UV, DisinfectResult.PASS, null);
    }

    private static DisinfectPayload fail(String defect) {
        return new DisinfectPayload(BATCH, DisinfectMethod.HEAT, DisinfectResult.FAIL, defect);
    }

    @Test
    void passRejectsWhenUseCountReachedMax() {
        TransitionRule t09 = rules.get("T09");
        TransitionContext c = ctx(t09, bag(50), pass());

        assertThatThrownBy(() -> t09.getGuard().check(c))
                .isInstanceOfSatisfying(BizException.class,
                        e -> assertThat(e.getErrorCode()).isEqualTo(ErrorCode.MAX_USE_REACHED));
    }

    @Test
    void passRejectsWhenScopeDenied() {
        TransitionRule t09 = rules.get("T09");
        doThrow(new BizException(ErrorCode.FORBIDDEN_DATA)).when(scope).requireOwnStation(7L);
        TransitionContext c = ctx(t09, bag(3), pass());

        assertThatThrownBy(() -> t09.getGuard().check(c))
                .isInstanceOfSatisfying(BizException.class,
                        e -> assertThat(e.getErrorCode()).isEqualTo(ErrorCode.FORBIDDEN_DATA));
    }

    @Test
    void passWritesRecordAdjustsStockAndPushes() {
        TransitionRule t09 = rules.get("T09");
        TransitionContext c = ctx(t09, bag(3), pass());
        t09.getGuard().check(c);

        t09.getAction().apply(c);

        ArgumentCaptor<DisinfectRecord> captor = ArgumentCaptor.forClass(DisinfectRecord.class);
        verify(disinfectMapper).insert(captor.capture());
        DisinfectRecord record = captor.getValue();
        assertThat(record.getResult()).isEqualTo("PASS");
        assertThat(record.getDefectDesc()).isNull();
        assertThat(record.getBatchNo()).isEqualTo(BATCH);
        assertThat(record.getStationId()).isEqualTo(7L);
        assertThat(record.getDisinfectedAt()).isEqualTo(NOW);
        assertThat(c.getRefType()).isEqualTo("DISINFECT");
        assertThat(c.getRefNo()).isEqualTo(BATCH);
        assertThat(t09.getStock().compute(c)).containsExactly(new StockAdjust(7L, 1));
        assertThat(c.pushes()).extracting(PushMessage::type)
                .containsExactly(PushMessage.STOCK_CHANGED, PushMessage.DASHBOARD_CHANGED);
        verify(maintenanceMapper, never()).insert(any(MaintenanceRecord.class));
    }

    @Test
    void failRequiresDefectDescription() {
        TransitionRule t10 = rules.get("T10");

        for (String defect : new String[]{null, "   "}) {
            TransitionContext c = ctx(t10, bag(3), fail(defect));
            assertThatThrownBy(() -> t10.getGuard().check(c))
                    .isInstanceOfSatisfying(BizException.class,
                            e -> assertThat(e.getErrorCode()).isEqualTo(ErrorCode.PARAM_INVALID));
        }
    }

    @Test
    void failWritesFailRecordAndOpenRepairWithoutStockChange() {
        TransitionRule t10 = rules.get("T10");
        TransitionContext c = ctx(t10, bag(3), fail("封口破损"));
        t10.getGuard().check(c);

        t10.getAction().apply(c);

        ArgumentCaptor<DisinfectRecord> recordCaptor = ArgumentCaptor.forClass(DisinfectRecord.class);
        verify(disinfectMapper).insert(recordCaptor.capture());
        assertThat(recordCaptor.getValue().getResult()).isEqualTo("FAIL");
        assertThat(recordCaptor.getValue().getDefectDesc()).isEqualTo("封口破损");

        ArgumentCaptor<MaintenanceRecord> repairCaptor = ArgumentCaptor.forClass(MaintenanceRecord.class);
        verify(maintenanceMapper).insert(repairCaptor.capture());
        MaintenanceRecord repair = repairCaptor.getValue();
        assertThat(repair.getType()).isEqualTo("REPAIR");
        assertThat(repair.getStatus()).isEqualTo("OPEN");
        assertThat(repair.getDescription()).isEqualTo("封口破损");
        assertThat(repair.getBagId()).isEqualTo(100L);
        assertThat(repair.getReporterId()).isEqualTo(10L);

        assertThat(t10.getStock().compute(c)).isEmpty();
        assertThat(c.pushes()).extracting(PushMessage::type).containsExactly(PushMessage.DASHBOARD_CHANGED);
    }

    @Test
    void disinfectRulesAreStationAdminOnly() {
        TransitionRule t09 = rules.get("T09");
        Operator platform = new Operator(1L, Role.PLATFORM_ADMIN, null);

        assertThatThrownBy(() -> t09.requireRole(platform))
                .isInstanceOfSatisfying(BizException.class,
                        e -> assertThat(e.getErrorCode()).isEqualTo(ErrorCode.FORBIDDEN_ROLE));
        assertThat(List.of(rules.get("T09").getFrom(), rules.get("T10").getFrom()))
                .containsOnly(BagStatus.RECYCLING);
    }
}
