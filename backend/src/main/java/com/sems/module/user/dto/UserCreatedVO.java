package com.sems.module.user.dto;

/** 创建管理员 / 重置密码的响应。initialPassword 只在此响应中出现一次（SDS 9.2）。 */
public record UserCreatedVO(Long id, String phone, String initialPassword) {
}
