package com.sems.security;

/**
 * 令牌认证契约（P2-A 实现，HTTP 拦截器与 WebSocket 共用同一实现，SDS 7.1.3、7.3.1）。
 * 顺序：验签/alg/exp → jti 黑名单 → 回源 sys_user（DISABLED → 1005 优先；role/sid/tv 不一致 → 1001）。
 */
public interface TokenAuthenticator {

    /**
     * @param token 不含 "Bearer " 前缀的 JWT
     * @return 认证通过的登录用户（含 mustChangePassword 判定所需信息由实现自行处理）
     * @throws com.sems.common.BizException 1001 或 1005
     */
    AuthenticatedUser authenticate(String token);

    /** 认证结果：登录用户 + 是否须先改密 + 令牌剩余有效秒数（登出黑名单 TTL 用）。 */
    record AuthenticatedUser(LoginUser user, boolean mustChangePassword, long remainingSeconds) {
    }
}
