package com.sems.unit;

import com.sems.config.RedisConfig;
import io.lettuce.core.ClientOptions;
import org.junit.jupiter.api.Test;
import org.springframework.data.redis.connection.lettuce.LettuceClientConfiguration;

import java.time.Duration;

import static org.assertj.core.api.Assertions.assertThat;

class RedisConfigTest {

    @Test
    void disconnectedCommandsAreRejectedNotQueued() {
        assertThat(clientOptions().getDisconnectedBehavior())
                .isEqualTo(ClientOptions.DisconnectedBehavior.REJECT_COMMANDS);
    }

    @Test
    void autoReconnectStaysEnabled() {
        assertThat(clientOptions().isAutoReconnect()).isTrue();
    }

    @Test
    void connectTimeoutIsTwoSeconds() {
        assertThat(clientOptions().getSocketOptions().getConnectTimeout()).isEqualTo(Duration.ofSeconds(2));
    }

    private static ClientOptions clientOptions() {
        LettuceClientConfiguration.LettuceClientConfigurationBuilder builder = LettuceClientConfiguration.builder();
        new RedisConfig().lettuceFailFast(Duration.ofSeconds(2)).customize(builder);
        return builder.build().getClientOptions().orElseThrow();
    }
}
