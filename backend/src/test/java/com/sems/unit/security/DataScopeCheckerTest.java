package com.sems.unit.security;

import com.sems.common.BizException;
import com.sems.common.ErrorCode;
import com.sems.security.CurrentUser;
import com.sems.security.DataScopeChecker;
import com.sems.security.LoginUser;
import com.sems.security.Role;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class DataScopeCheckerTest {

    private final DataScopeChecker checker = new DataScopeChecker();

    @AfterEach
    void tearDown() {
        CurrentUser.clear();
    }

    @Test
    void requireSelfAllowsOwnerOnly() {
        login(Role.USER, null);

        assertThatCode(() -> checker.requireSelf(1L)).doesNotThrowAnyException();
        assertForbiddenData(() -> checker.requireSelf(2L));
    }

    @Test
    void stationAdminMustMatchStation() {
        login(Role.STATION_ADMIN, 5L);

        assertThatCode(() -> checker.requireOwnStation(5L)).doesNotThrowAnyException();
        assertForbiddenData(() -> checker.requireOwnStation(6L));
        assertThat(checker.isPlatform()).isFalse();
        assertThat(checker.stationScopeOrNull()).isEqualTo(5L);
    }

    @Test
    void platformPassesStationCheckAndIsNotFiltered() {
        login(Role.PLATFORM_ADMIN, null);

        assertThatCode(() -> checker.requireOwnStation(6L)).doesNotThrowAnyException();
        assertThat(checker.isPlatform()).isTrue();
        assertThat(checker.stationScopeOrNull()).isNull();
    }

    @Test
    void plainUserFailsStationCheck() {
        login(Role.USER, null);

        assertForbiddenData(() -> checker.requireOwnStation(5L));
    }

    @Test
    void withoutLoginFailsWith1001() {
        assertThatThrownBy(() -> checker.requireSelf(1L))
                .isInstanceOf(BizException.class)
                .satisfies(e -> assertThat(((BizException) e).getErrorCode()).isEqualTo(ErrorCode.UNAUTHORIZED));
    }

    private static void login(Role role, Long stationId) {
        CurrentUser.set(new LoginUser(1L, role, stationId, "jti", 0));
    }

    private static void assertForbiddenData(Runnable call) {
        assertThatThrownBy(call::run)
                .isInstanceOf(BizException.class)
                .satisfies(e -> assertThat(((BizException) e).getErrorCode()).isEqualTo(ErrorCode.FORBIDDEN_DATA));
    }
}
