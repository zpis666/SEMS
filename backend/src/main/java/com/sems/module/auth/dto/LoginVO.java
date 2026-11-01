package com.sems.module.auth.dto;

/** 登录响应：令牌、有效秒数与本人信息（本人资料允许完整手机号）。 */
public record LoginVO(String token, long expiresIn, UserInfo user) {

    public record UserInfo(Long id, String phone, String nickname, String role, Long stationId,
                           boolean mustChangePassword) {
    }
}
