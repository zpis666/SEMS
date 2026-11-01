package com.sems.module.user.dto;

import com.sems.security.ValidPassword;
import jakarta.validation.constraints.NotBlank;

public record ChangePasswordReq(
        @NotBlank(message = "旧密码不能为空")
        String oldPassword,

        @ValidPassword
        String newPassword) {
}
