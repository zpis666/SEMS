package com.sems.config;

import io.lettuce.core.ClientOptions;
import io.lettuce.core.SocketOptions;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.data.redis.LettuceClientConfigurationBuilderCustomizer;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

import java.time.Duration;

/**
 * Redis 快速失败（基线 4.5，D-perf-01）：断线期间立即拒绝命令而不排队，否则请求挂起并占满 Tomcat 线程。
 * 替换 ClientOptions 后 Boot 按属性生成的连接超时不再生效，故在此写入 SocketOptions；
 * 命令超时仍由 spring.data.redis.timeout 提供（位于 LettuceClientConfiguration，不受影响）。
 */
@Configuration
public class RedisConfig {

    @Bean
    public LettuceClientConfigurationBuilderCustomizer lettuceFailFast(
            @Value("${spring.data.redis.connect-timeout:2s}") Duration connectTimeout) {
        return builder -> builder.clientOptions(ClientOptions.builder()
                .autoReconnect(true)
                .disconnectedBehavior(ClientOptions.DisconnectedBehavior.REJECT_COMMANDS)
                .socketOptions(SocketOptions.builder().connectTimeout(connectTimeout).build())
                .build());
    }
}
