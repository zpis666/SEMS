package com.sems.module.auth.service;

import com.sems.config.SemsProperties;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.stereotype.Service;

import javax.imageio.ImageIO;
import java.awt.Color;
import java.awt.Font;
import java.awt.Graphics2D;
import java.awt.RenderingHints;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.security.SecureRandom;
import java.time.Duration;
import java.util.Base64;
import java.util.Locale;
import java.util.UUID;

/**
 * 图形验证码（SDS 5.1.1、9.2）。答案存 Redis sems:captcha:{id}，TTL = C-11；
 * 校验用 GETDEL，成功与失败都作废。Redis 异常直接向上抛，由全局处理器输出 5000（fail-closed）。
 */
@Service
public class CaptchaService {

    static final String KEY_PREFIX = "sems:captcha:";

    // 去掉易混字符 0/O、1/I
    private static final String CHARSET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    private static final int CODE_LENGTH = 4;
    private static final int WIDTH = 120;
    private static final int HEIGHT = 40;

    private final StringRedisTemplate redis;
    private final long ttlSeconds;
    private final SecureRandom random = new SecureRandom();

    public CaptchaService(StringRedisTemplate redis, SemsProperties props) {
        this.redis = redis;
        this.ttlSeconds = props.getCaptcha().getTtlSeconds();
    }

    /** imageBase64 为完整的 data URI（data:image/png;base64,...），前端可直接用于 img 的 src。 */
    public record Captcha(String captchaId, String imageBase64) {
    }

    public Captcha generate() {
        String code = randomCode();
        String id = UUID.randomUUID().toString();
        redis.opsForValue().set(KEY_PREFIX + id, code, Duration.ofSeconds(ttlSeconds));
        return new Captcha(id, "data:image/png;base64," + Base64.getEncoder().encodeToString(render(code)));
    }

    /** 读即删；不区分大小写。验证码不存在、过期或答案错误均返回 false。 */
    public boolean verifyAndConsume(String captchaId, String code) {
        if (captchaId == null || code == null) {
            return false;
        }
        String expected = redis.opsForValue().getAndDelete(KEY_PREFIX + captchaId);
        return expected != null && expected.equalsIgnoreCase(code.trim());
    }

    private String randomCode() {
        var sb = new StringBuilder(CODE_LENGTH);
        for (int i = 0; i < CODE_LENGTH; i++) {
            sb.append(CHARSET.charAt(random.nextInt(CHARSET.length())));
        }
        return sb.toString().toUpperCase(Locale.ROOT);
    }

    private byte[] render(String code) {
        var image = new BufferedImage(WIDTH, HEIGHT, BufferedImage.TYPE_INT_RGB);
        Graphics2D g = image.createGraphics();
        try {
            g.setRenderingHint(RenderingHints.KEY_ANTIALIASING, RenderingHints.VALUE_ANTIALIAS_ON);
            g.setColor(new Color(245, 247, 250));
            g.fillRect(0, 0, WIDTH, HEIGHT);
            // 干扰线与噪点，抬高机器识别成本
            for (int i = 0; i < 6; i++) {
                g.setColor(randomColor(150));
                g.drawLine(random.nextInt(WIDTH), random.nextInt(HEIGHT),
                        random.nextInt(WIDTH), random.nextInt(HEIGHT));
            }
            for (int i = 0; i < 80; i++) {
                g.setColor(randomColor(120));
                g.fillRect(random.nextInt(WIDTH), random.nextInt(HEIGHT), 1, 1);
            }
            g.setFont(new Font(Font.SANS_SERIF, Font.BOLD, 26));
            for (int i = 0; i < code.length(); i++) {
                g.setColor(randomColor(40));
                double angle = (random.nextDouble() - 0.5) * 0.5;
                int x = 12 + i * 26;
                int y = 28 + random.nextInt(5);
                g.rotate(angle, x, y);
                g.drawString(String.valueOf(code.charAt(i)), x, y);
                g.rotate(-angle, x, y);
            }
        } finally {
            g.dispose();
        }
        try (var out = new ByteArrayOutputStream()) {
            ImageIO.write(image, "png", out);
            return out.toByteArray();
        } catch (IOException e) {
            throw new IllegalStateException("验证码图片生成失败", e);
        }
    }

    private Color randomColor(int max) {
        return new Color(random.nextInt(max), random.nextInt(max), random.nextInt(max));
    }
}
