package com.sems.module.user.dto;

import com.sems.security.Role;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

/** 平台修改用户。角色或绑定站点变化时 token_version+1（业务层判断）。 */
public record UpdateUserReq(
        @NotBlank(message = "昵称不能为空")
        @Size(max = 20, message = "昵称不能超过 20 个字符")
        String nickname,

        @NotNull(message = "角色不能为空")
        Role role,

        Long stationId) {
}
