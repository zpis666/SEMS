package com.sems.security;

import java.lang.annotation.Documented;
import java.lang.annotation.ElementType;
import java.lang.annotation.Retention;
import java.lang.annotation.RetentionPolicy;
import java.lang.annotation.Target;

/**
 * 接口权限声明（SDS 4.2）。方法级优先，缺省回退类级；两者都没有则拦截器默认拒绝（2001）。
 * 匿名接口白名单仅 captcha、register、login、health。
 */
@Documented
@Target({ElementType.METHOD, ElementType.TYPE})
@Retention(RetentionPolicy.RUNTIME)
public @interface RequireRole {

    /** 允许的角色集合；"登录即可"需写全三个角色。 */
    Role[] value() default {};

    /** 匿名接口（仅登录、注册、验证码、健康检查）。 */
    boolean anonymous() default false;
}
