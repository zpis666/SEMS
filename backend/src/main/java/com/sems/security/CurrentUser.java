package com.sems.security;

import com.sems.common.BizException;
import com.sems.common.ErrorCode;

/** 基于 ThreadLocal 的当前用户。请求结束必须 clear（由拦截器保证）。 */
public final class CurrentUser {

    private static final ThreadLocal<LoginUser> HOLDER = new ThreadLocal<>();

    private CurrentUser() {
    }

    /** 未登录时返回 null。 */
    public static LoginUser get() {
        return HOLDER.get();
    }

    /** 未登录时抛 1001。 */
    public static LoginUser require() {
        LoginUser user = HOLDER.get();
        if (user == null) {
            throw new BizException(ErrorCode.UNAUTHORIZED);
        }
        return user;
    }

    public static void set(LoginUser user) {
        HOLDER.set(user);
    }

    public static void clear() {
        HOLDER.remove();
    }
}
