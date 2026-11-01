package com.sems.security;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.sems.common.BizException;
import com.sems.common.ErrorCode;
import com.sems.module.user.entity.SysUser;
import com.sems.module.user.mapper.SysUserMapper;
import org.springframework.stereotype.Component;

import java.time.Clock;
import java.time.Duration;
import java.util.Objects;

/**
 * 令牌认证（SDS 7.1.3）：验签/exp → 黑名单 → 回源 sys_user。
 * 账号禁用优先返回 1005，其余令牌与账号不一致一律 1001。
 */
@Component
public class JwtTokenAuthenticator implements TokenAuthenticator {

    private final JwtService jwtService;
    private final TokenBlacklist blacklist;
    private final SysUserMapper userMapper;
    private final Clock clock;

    public JwtTokenAuthenticator(JwtService jwtService, TokenBlacklist blacklist,
                                 SysUserMapper userMapper, Clock clock) {
        this.jwtService = jwtService;
        this.blacklist = blacklist;
        this.userMapper = userMapper;
        this.clock = clock;
    }

    @Override
    public AuthenticatedUser authenticate(String token) {
        JwtService.TokenClaims claims = jwtService.parse(token);
        if (blacklist.isDenied(claims.jti())) {
            throw new BizException(ErrorCode.UNAUTHORIZED);
        }

        SysUser user = userMapper.selectOne(new LambdaQueryWrapper<SysUser>()
                .select(SysUser::getId, SysUser::getRole, SysUser::getStationId, SysUser::getStatus,
                        SysUser::getTokenVersion, SysUser::getMustChangePassword)
                .eq(SysUser::getId, claims.userId()));
        if (user == null) {
            throw new BizException(ErrorCode.UNAUTHORIZED);
        }
        if ("DISABLED".equals(user.getStatus())) {
            throw new BizException(ErrorCode.ACCOUNT_DISABLED);
        }
        if (!claims.role().name().equals(user.getRole())
                || !Objects.equals(claims.stationId(), user.getStationId())
                || claims.tokenVersion() != user.getTokenVersion()) {
            throw new BizException(ErrorCode.UNAUTHORIZED);
        }

        var loginUser = new LoginUser(user.getId(), claims.role(), user.getStationId(), claims.jti(),
                user.getTokenVersion());
        long remaining = Math.max(0, Duration.between(clock.instant(), claims.expiresAt()).getSeconds());
        return new AuthenticatedUser(loginUser, Boolean.TRUE.equals(user.getMustChangePassword()), remaining);
    }
}
