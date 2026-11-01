package com.sems.common;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.SerializationFeature;
import com.fasterxml.jackson.databind.json.JsonMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.fasterxml.jackson.databind.node.TextNode;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.web.multipart.MultipartFile;

import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Set;

/** 脱敏工具（SDS 7.6.4）。 */
public final class MaskUtils {

    static final String SECRET_MASK = "******";
    static final String TRUNCATED_SUFFIX = "…(truncated)";
    static final int PARAMS_MAX_LENGTH = 2000;
    static final String UNSERIALIZABLE = "<unserializable>";

    private static final Set<String> SECRET_FIELDS = Set.of(
            "password", "oldpassword", "newpassword", "token", "captchacode");
    private static final Set<String> PHONE_FIELDS = Set.of("phone", "recipientphone");

    // 注册 JavaTimeModule，时间字段按 ISO 文本序列化，避免 LocalDateTime 入参使审计失败
    private static final JsonMapper MAPPER = JsonMapper.builder()
            .findAndAddModules()
            .disable(SerializationFeature.WRITE_DATES_AS_TIMESTAMPS)
            .build();

    private MaskUtils() {
    }

    /** 手机号掩码 138****1234；非 11 位整体掩码，不保留任何原文。 */
    public static String maskPhone(String phone) {
        if (phone == null) {
            return null;
        }
        if (phone.length() != 11) {
            return "****";
        }
        return phone.substring(0, 3) + "****" + phone.substring(7);
    }

    /**
     * 把接口入参脱敏为 JSON 数组字符串。HttpServletRequest、HttpServletResponse、MultipartFile 不序列化。
     * 超过 2000 字符截断并标 …(truncated)。
     */
    public static String maskParams(Object[] args) {
        var masked = new ArrayList<JsonNode>();
        if (args != null) {
            for (Object arg : args) {
                if (arg == null || arg instanceof HttpServletRequest || arg instanceof HttpServletResponse
                        || arg instanceof MultipartFile) {
                    continue;
                }
                masked.add(maskArg(arg));
            }
        }
        String json = toJson(masked);
        if (json.length() > PARAMS_MAX_LENGTH) {
            json = json.substring(0, PARAMS_MAX_LENGTH - TRUNCATED_SUFFIX.length()) + TRUNCATED_SUFFIX;
        }
        return json;
    }

    /** 单个参数序列化失败不得影响业务请求，记为占位文本。 */
    private static JsonNode maskArg(Object arg) {
        try {
            return maskNode(MAPPER.valueToTree(arg));
        } catch (RuntimeException e) {
            return TextNode.valueOf(UNSERIALIZABLE);
        }
    }

    private static JsonNode maskNode(JsonNode node) {
        if (node instanceof ObjectNode obj) {
            var names = new ArrayList<String>();
            obj.fieldNames().forEachRemaining(names::add);
            for (String name : names) {
                String key = name.toLowerCase(Locale.ROOT);
                JsonNode value = obj.get(name);
                if (SECRET_FIELDS.contains(key)) {
                    obj.put(name, SECRET_MASK);
                } else if (PHONE_FIELDS.contains(key) && value.isTextual()) {
                    obj.put(name, maskPhone(value.asText()));
                } else {
                    obj.set(name, maskNode(value));
                }
            }
        } else if (node instanceof ArrayNode array) {
            for (int i = 0; i < array.size(); i++) {
                array.set(i, maskNode(array.get(i)));
            }
        }
        return node;
    }

    private static String toJson(List<JsonNode> nodes) {
        try {
            return MAPPER.writeValueAsString(nodes);
        } catch (Exception e) {
            return "[]";
        }
    }
}
