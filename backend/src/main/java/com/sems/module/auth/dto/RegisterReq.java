package com.sems.module.auth.dto;

import com.sems.security.ValidPassword;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

/** 注册请求。昵称 1~20 字符，去首尾空白后由 AuthService 再次校验非空。 */
public record RegisterReq(
        @NotBlank(message = "手机号不能为空")
        @Pattern(regexp = "^1[3-9]\\d{9}$", message = "手机号格式不正确")
        String phone,

        @ValidPassword
        String password,

        @NotBlank(message = "昵称不能为空")
        @Size(max = 20, message = "昵称不能超过 20 个字符")
        String nickname,

        @NotBlank(message = "验证码 ID 不能为空")
        String captchaId,

        @NotBlank(message = "验证码不能为空")
        String captchaCode) {
}
