package com.sems.integration.p3c;

import com.sems.integration.AbstractIT;
import com.sems.security.JwtService;
import com.sems.security.PasswordService;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.web.client.TestRestTemplate;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.jdbc.core.JdbcTemplate;
import org.junit.jupiter.api.BeforeEach;

/** P3-C 集成测试基类：注入依赖并构造数据辅助。 */
abstract class P3cIT extends AbstractIT {

    @Autowired
    protected JdbcTemplate jdbc;

    @Autowired
    protected JwtService jwtService;

    @Autowired
    protected PasswordService passwords;

    @Autowired
    protected TestRestTemplate rest;

    @Autowired
    protected StringRedisTemplate redis;

    protected P3cFixture f;

    @BeforeEach
    void setUpFixture() {
        f = new P3cFixture(jdbc, jwtService, passwords, rest);
    }
}
