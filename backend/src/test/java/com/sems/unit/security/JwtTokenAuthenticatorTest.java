package com.sems.unit.security;

import com.sems.common.BizException;
import com.sems.common.ErrorCode;
import com.sems.module.user.entity.SysUser;
import com.sems.module.user.mapper.SysUserMapper;
import com.sems.security.JwtService;
import com.sems.security.JwtTokenAuthenticator;
import com.sems.security.Role;
import com.sems.security.TokenAuthenticator;
import com.sems.security.TokenBlacklist;
import com.baomidou.mybatisplus.core.MybatisConfiguration;
import com.baomidou.mybatisplus.core.MybatisMapperBuilderAssistant;
import com.baomidou.mybatisplus.core.metadata.TableInfoHelper;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.time.Clock;
import java.time.Instant;
import java.time.ZoneId;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

class JwtTokenAuthenticatorTest {

    private static final Instant NOW = Instant.parse("2026-11-01T08:00:00Z");

    private JwtService jwtService;
    private TokenBlacklist blacklist;
    private SysUserMapper userMapper;
    private JwtTokenAuthenticator authenticator;

    /** 单元测试不启动 Spring，需手动注册实体的 Lambda 列缓存，否则 LambdaQueryWrapper 无法解析列名。 */
    @BeforeAll
    static void initMybatisPlusTableInfo() {
        TableInfoHelper.initTableInfo(new MybatisMapperBuilderAssistant(new MybatisConfiguration(), ""), SysUser.class);
    }

    @BeforeEach
    void setUp() {
        Clock clock = Clock.fixed(NOW, ZoneId.of("UTC"));
        jwtService = new JwtService(JwtServiceTest.props("unit-test-secret-key-0123456789abcdef"), clock);
        blacklist = mock(TokenBlacklist.class);
        userMapper = mock(SysUserMapper.class);
        authenticator = new JwtTokenAuthenticator(jwtService, blacklist, userMapper, clock);
    }

    @Test
    void validTokenReturnsLoginUser() {
        SysUser db = JwtServiceTest.user(7L, Role.STATION_ADMIN, 2L, 1);
        db.setMustChangePassword(true);
        when(userMapper.selectOne(any())).thenReturn(db);
        String token = jwtService.issue(db).token();

        TokenAuthenticator.AuthenticatedUser result = authenticator.authenticate(token);

        assertThat(result.user().userId()).isEqualTo(7L);
        assertThat(result.user().role()).isEqualTo(Role.STATION_ADMIN);
        assertThat(result.user().stationId()).isEqualTo(2L);
        assertThat(result.user().tokenVersion()).isEqualTo(1);
        assertThat(result.mustChangePassword()).isTrue();
        assertThat(result.remainingSeconds()).isEqualTo(7200);
    }

    @Test
    void blacklistedTokenIsRejected() {
        SysUser db = JwtServiceTest.user(7L, Role.USER, null, 0);
        when(userMapper.selectOne(any())).thenReturn(db);
        when(blacklist.isDenied(any())).thenReturn(true);
        String token = jwtService.issue(db).token();

        assertCode(token, ErrorCode.UNAUTHORIZED);
    }

    @Test
    void disabledAccountWinsOverTokenVersionMismatch() {
        // 顺序：DISABLED 优先返回 1005，即使 tv 也已不一致
        SysUser issuedFor = JwtServiceTest.user(7L, Role.USER, null, 0);
        String token = jwtService.issue(issuedFor).token();
        SysUser db = JwtServiceTest.user(7L, Role.USER, null, 5);
        db.setStatus("DISABLED");
        when(userMapper.selectOne(any())).thenReturn(db);

        assertCode(token, ErrorCode.ACCOUNT_DISABLED);
    }

    @Test
    void roleStationOrVersionMismatchIsUnauthorized() {
        SysUser issuedFor = JwtServiceTest.user(7L, Role.STATION_ADMIN, 2L, 0);
        String token = jwtService.issue(issuedFor).token();

        SysUser roleChanged = JwtServiceTest.user(7L, Role.USER, null, 0);
        when(userMapper.selectOne(any())).thenReturn(roleChanged);
        assertCode(token, ErrorCode.UNAUTHORIZED);

        SysUser stationChanged = JwtServiceTest.user(7L, Role.STATION_ADMIN, 3L, 0);
        when(userMapper.selectOne(any())).thenReturn(stationChanged);
        assertCode(token, ErrorCode.UNAUTHORIZED);

        SysUser versionChanged = JwtServiceTest.user(7L, Role.STATION_ADMIN, 2L, 1);
        when(userMapper.selectOne(any())).thenReturn(versionChanged);
        assertCode(token, ErrorCode.UNAUTHORIZED);
    }

    @Test
    void missingUserIsUnauthorized() {
        String token = jwtService.issue(JwtServiceTest.user(7L, Role.USER, null, 0)).token();
        when(userMapper.selectOne(any())).thenReturn(null);

        assertCode(token, ErrorCode.UNAUTHORIZED);
    }

    private void assertCode(String token, ErrorCode expected) {
        assertThatThrownBy(() -> authenticator.authenticate(token))
                .isInstanceOf(BizException.class)
                .satisfies(e -> assertThat(((BizException) e).getErrorCode()).isEqualTo(expected));
    }
}
