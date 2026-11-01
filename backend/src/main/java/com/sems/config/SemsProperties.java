package com.sems.config;

import jakarta.validation.Valid;
import jakarta.validation.constraints.AssertTrue;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import lombok.Data;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.validation.annotation.Validated;

import java.nio.charset.StandardCharsets;
import java.time.Duration;

/**
 * 口径配置（基线第 9 章）。数值只来自 application.yml，这里不设默认值，
 * 缺失即启动失败。ConfigContractTest 断言 yml 与基线一致。
 */
@Data
@Validated
@ConfigurationProperties("sems")
public class SemsProperties {

    @Valid @NotNull private Borrow borrow;          // C-01
    @Valid @NotNull private Order order;            // C-02、C-04
    @Valid @NotNull private Allocation allocation;  // C-05
    @Valid @NotNull private Bag bag;                // C-06、C-08
    @Valid @NotNull private Batch batch;            // C-07
    @Valid @NotNull private Page page;              // C-09
    @Valid @NotNull private Auth auth;              // C-10
    @Valid @NotNull private Captcha captcha;        // C-11
    @Valid @NotNull private Stock stock;            // C-12、C-26、C-27、C-28
    @Valid @NotNull private Job job;                // C-03、C-13
    @Valid @NotNull private Rate rate;              // C-14
    @Valid @NotNull private Jwt jwt;                // C-17
    @Valid @NotNull private Ws ws;                  // C-19
    @Valid @NotNull private Qrcode qrcode;          // C-23

    @Data
    public static class Borrow {
        @Min(1) private int maxHolding;
    }

    @Data
    public static class Order {
        @Min(1) private int overdueDays;
        @Min(1) private int lostDays;
    }

    @Data
    public static class Allocation {
        @Min(1) private int lostHours;
    }

    @Data
    public static class Bag {
        @Min(1) private int defaultMaxUse;
        @Min(1) private int createMax;
    }

    @Data
    public static class Batch {
        @Min(1) private int maxSize;
    }

    @Data
    public static class Page {
        @Min(1) private int maxSize;
    }

    @Data
    public static class Auth {
        @Min(1) private int maxFail;
        @Min(1) private int lockMinutes;
    }

    @Data
    public static class Captcha {
        @Min(1) private int ttlSeconds;
    }

    @Data
    public static class Stock {
        @Min(1) private int cacheTtlHours;
        @Min(1) private int initLockSeconds;
        @Min(0) private int instantReconcileCooldownSeconds;
        @Min(0) private int reconcileReadGapSeconds;
    }

    @Data
    public static class Job {
        @NotBlank private String overdueCron;
        @NotBlank private String reconcileCron;
    }

    @Data
    public static class Rate {
        @Min(1) private int loginPerIp;
        @Min(1) private int captchaPerIp;
        @Min(1) private int borrowPerUser;
        @Min(1) private int scanPerUser;
    }

    @Data
    public static class Jwt {

        /** 密钥 UTF-8 字节长度须 ≥ 32（C-17），缺失或过短启动失败。 */
        @NotBlank private String secret;
        @NotNull private Duration ttl;

        @AssertTrue(message = "sems.jwt.secret 的 UTF-8 字节长度须不少于 32")
        public boolean isSecretLengthOk() {
            return secret != null && secret.getBytes(StandardCharsets.UTF_8).length >= 32;
        }
    }

    @Data
    public static class Ws {
        @Min(1) private int authTimeoutSeconds;
        @Min(1) private int heartbeatSeconds;
    }

    @Data
    public static class Qrcode {
        @NotBlank private String baseUrl;
    }
}
