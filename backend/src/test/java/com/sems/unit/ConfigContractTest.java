package com.sems.unit;

import com.sems.config.SemsProperties;
import org.junit.jupiter.api.Test;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.boot.env.YamlPropertySourceLoader;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;
import org.springframework.context.ConfigurableApplicationContext;
import org.springframework.core.env.ConfigurableEnvironment;
import org.springframework.core.io.ClassPathResource;

import java.io.IOException;
import java.io.UncheckedIOException;
import java.time.Duration;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * 断言 application.yml 中的 sems.* 与基线第 9 章口径登记册一致（NFR-MNT-02）。
 * 运行时 jwt 密钥与二维码域名由测试给出，因为生产值来自环境变量。
 */
class ConfigContractTest {

    private static final String VALID_SECRET = "k".repeat(32);

    @Test
    void ymlMatchesBaselineRegister() {
        runner(VALID_SECRET).run(ctx -> {
            assertThat(ctx).hasNotFailed();
            SemsProperties p = ctx.getBean(SemsProperties.class);

            assertThat(p.getBorrow().getMaxHolding()).isEqualTo(3);                 // C-01
            assertThat(p.getOrder().getOverdueDays()).isEqualTo(7);                 // C-02
            assertThat(p.getJob().getOverdueCron()).isEqualTo("0 0 * * * *");       // C-03
            assertThat(p.getOrder().getLostDays()).isEqualTo(14);                   // C-04
            assertThat(p.getAllocation().getLostHours()).isEqualTo(72);             // C-05
            assertThat(p.getBag().getDefaultMaxUse()).isEqualTo(50);                // C-06
            assertThat(p.getBatch().getMaxSize()).isEqualTo(100);                   // C-07
            assertThat(p.getBag().getCreateMax()).isEqualTo(200);                   // C-08
            assertThat(p.getPage().getMaxSize()).isEqualTo(100);                    // C-09
            assertThat(p.getAuth().getMaxFail()).isEqualTo(5);                      // C-10
            assertThat(p.getAuth().getLockMinutes()).isEqualTo(15);                 // C-10
            assertThat(p.getCaptcha().getTtlSeconds()).isEqualTo(180);              // C-11
            assertThat(p.getStock().getCacheTtlHours()).isEqualTo(24);              // C-12
            assertThat(p.getJob().getReconcileCron()).isEqualTo("0 */10 * * * *");  // C-13
            assertThat(p.getRate().getLoginPerIp()).isEqualTo(10);                  // C-14
            assertThat(p.getRate().getCaptchaPerIp()).isEqualTo(20);                // C-14
            assertThat(p.getRate().getBorrowPerUser()).isEqualTo(20);               // C-14
            assertThat(p.getRate().getScanPerUser()).isEqualTo(60);                 // C-14
            assertThat(p.getJwt().getTtl()).isEqualTo(Duration.ofHours(2));         // C-17
            assertThat(p.getStock().getInitLockSeconds()).isEqualTo(5);             // C-26
            assertThat(p.getStock().getInstantReconcileCooldownSeconds()).isEqualTo(30); // C-27
            assertThat(p.getStock().getReconcileReadGapSeconds()).isEqualTo(1);     // C-28
            assertThat(p.getWs().getAuthTimeoutSeconds()).isEqualTo(10);            // C-19
            assertThat(p.getWs().getHeartbeatSeconds()).isEqualTo(30);              // C-19
            assertThat(p.getQrcode().getBaseUrl()).isEqualTo("http://localhost:8080"); // C-23
        });
    }

    @Test
    void jwtSecretShorterThan32BytesFailsStartup() {
        runner("k".repeat(31)).run(ctx -> assertThat(ctx).hasFailed());
    }

    @Test
    void jwtSecretLengthIsCountedInUtf8Bytes() {
        // 11 个汉字 = 33 字节，满足 ≥ 32 字节
        runner("密".repeat(11)).run(ctx -> assertThat(ctx).hasNotFailed());
        // 10 个汉字 = 30 字节，不满足
        runner("密".repeat(10)).run(ctx -> assertThat(ctx).hasFailed());
    }

    private static ApplicationContextRunner runner(String jwtSecret) {
        return new ApplicationContextRunner()
                .withUserConfiguration(PropsConfig.class)
                .withInitializer(ConfigContractTest::loadApplicationYml)
                .withPropertyValues("sems.jwt.secret=" + jwtSecret,
                        "sems.qrcode.base-url=http://localhost:8080");
    }

    /** 把 application.yml 作为最低优先级属性源加载；占位符 ${SEMS_JWT_SECRET} 由上面的测试值覆盖。 */
    private static void loadApplicationYml(ConfigurableApplicationContext ctx) {
        ConfigurableEnvironment env = ctx.getEnvironment();
        try {
            new YamlPropertySourceLoader()
                    .load("application", new ClassPathResource("application.yml"))
                    .forEach(env.getPropertySources()::addLast);
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }

    @EnableConfigurationProperties(SemsProperties.class)
    static class PropsConfig {
    }
}
