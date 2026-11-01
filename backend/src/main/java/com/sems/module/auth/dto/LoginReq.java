package com.sems.module.auth.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;

/** 登录请求。密码规则只在注册与改密时校验，登录只校验非空，避免泄露规则。 */
public record LoginReq(
        @NotBlank(message = "手机号不能为空")
        @Pattern(regexp = "^1[3-9]\\d{9}$", message = "手机号格式不正确")
        String phone,

        @NotBlank(message = "密码不能为空")
        String password,

        @NotBlank(message = "验证码 ID 不能为空")
        String captchaId,

        @NotBlank(message = "验证码不能为空")
        String captchaCode) {
}
