package com.sems.security;

import java.lang.annotation.Documented;
import java.lang.annotation.ElementType;
import java.lang.annotation.Retention;
import java.lang.annotation.RetentionPolicy;
import java.lang.annotation.Target;

/**
 * 应用层限流（SDS 9.8、C-14）。拦截器第 8 步执行；登录、验证码因为是匿名接口，由 Service 直接调用 RateLimiter。
 * scope 决定上限：login、captcha、borrow、scan，对应 sems.rate.* 配置。
 */
@Documented
@Target(ElementType.METHOD)
@Retention(RetentionPolicy.RUNTIME)
public @interface RateLimit {

    String scope();

    Key key();

    /** 限流维度：按客户端 IP（IpUtils）或按登录用户。 */
    enum Key {
        IP,
        USER
    }
}
