package com.sems.security;

/** 当前请求的登录身份；由 P2-A 的拦截器在回源 sys_user 校验后写入 CurrentUser。 */
public record LoginUser(Long userId, Role role, Long stationId, String jti, int tokenVersion) {
}
