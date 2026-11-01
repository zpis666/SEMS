package com.sems.module.user.dto;

import com.sems.common.PageQuery;
import com.sems.security.Role;
import jakarta.validation.constraints.Pattern;
import lombok.Data;
import lombok.EqualsAndHashCode;

/**
 * 用户列表筛选。phone 为前缀匹配（利用 uk_sys_user_phone 索引），只允许数字，最多 11 位。
 */
@Data
@EqualsAndHashCode(callSuper = true)
public class UserListQuery extends PageQuery {

    private Role role;

    @Pattern(regexp = "ENABLED|DISABLED", message = "状态只能是 ENABLED 或 DISABLED")
    private String status;

    @Pattern(regexp = "\\d{1,11}", message = "手机号筛选只能是数字前缀")
    private String phone;
}
