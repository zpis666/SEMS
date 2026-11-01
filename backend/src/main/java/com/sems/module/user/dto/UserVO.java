package com.sems.module.user.dto;

import com.sems.common.MaskUtils;
import com.sems.module.user.entity.SysUser;

import java.time.LocalDateTime;

/**
 * 用户出参。手机号：本人资料完整显示，管理端列表掩码（SDS 9.5）。
 * 不返回 password_hash、token_version、最后登录 IP。
 */
public record UserVO(
        Long id,
        String phone,
        String nickname,
        String role,
        Long stationId,
        String status,
        boolean mustChangePassword,
        LocalDateTime lastLoginAt,
        LocalDateTime createdAt) {

    public static UserVO of(SysUser user, boolean maskPhone) {
        return new UserVO(
                user.getId(),
                maskPhone ? MaskUtils.maskPhone(user.getPhone()) : user.getPhone(),
                user.getNickname(),
                user.getRole(),
                user.getStationId(),
                user.getStatus(),
                Boolean.TRUE.equals(user.getMustChangePassword()),
                user.getLastLoginAt(),
                user.getCreatedAt());
    }
}
