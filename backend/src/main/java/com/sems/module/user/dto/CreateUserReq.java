package com.sems.module.user.dto;

import com.sems.security.Role;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

/** 平台创建站管 / 平台管理员。role 只能是 STATION_ADMIN 或 PLATFORM_ADMIN（业务层校验）。 */
public record CreateUserReq(
        @NotBlank(message = "手机号不能为空")
        @Pattern(regexp = "^1[3-9]\\d{9}$", message = "手机号格式不正确")
        String phone,

        @NotBlank(message = "昵称不能为空")
        @Size(max = 20, message = "昵称不能超过 20 个字符")
        String nickname,

        @NotNull(message = "角色不能为空")
        Role role,

        Long stationId) {
}
