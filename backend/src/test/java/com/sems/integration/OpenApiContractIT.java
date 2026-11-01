package com.sems.integration;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.web.client.TestRestTemplate;
import org.springframework.http.ResponseEntity;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.regex.Pattern;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * OpenAPI 契约（SDS 6.7）：文档中恰好 57 个操作，每个都有中文 summary；
 * 同时把规范导出到 文档/openapi.json，供交付文档引用（本测试是唯一写入 文档/ 的代码）。
 */
class OpenApiContractIT extends AbstractIT {

    private static final int OPERATION_COUNT = 57;
    private static final List<String> VERBS = List.of("get", "post", "put", "delete", "patch");
    private static final Pattern HAN = Pattern.compile("\\p{IsHan}");
    private static final Path EXPORT = Path.of("..", "文档", "openapi.json");

    @Autowired
    private TestRestTemplate rest;

    @Autowired
    private ObjectMapper mapper;

    @Test
    void openApiDocumentHasFiftySevenChineseOperations() throws IOException {
        ResponseEntity<String> response = rest.getForEntity("/v3/api-docs", String.class);
        assertThat(response.getStatusCode().is2xxSuccessful()).isTrue();
        String body = response.getBody();
        assertThat(body).isNotBlank();

        JsonNode root = mapper.readTree(body);
        List<String> problems = new ArrayList<>();
        int operations = 0;
        for (var path : iterable(root.path("paths").fields())) {
            for (String verb : VERBS) {
                JsonNode op = path.getValue().path(verb);
                if (op.isMissingNode()) {
                    continue;
                }
                operations++;
                String summary = op.path("summary").asText("");
                if (summary.isBlank() || !HAN.matcher(summary).find()) {
                    problems.add(verb.toUpperCase() + " " + path.getKey() + " summary=\"" + summary + "\"");
                }
            }
        }

        assertThat(problems).isEmpty();
        assertThat(operations).isEqualTo(OPERATION_COUNT);

        export(root);
    }

    private static <T> Iterable<T> iterable(java.util.Iterator<T> it) {
        return () -> it;
    }

    private void export(JsonNode root) throws IOException {
        ObjectNode copy = ((ObjectNode) root).deepCopy();
        String json = mapper.writerWithDefaultPrettyPrinter().writeValueAsString(copy) + System.lineSeparator();
        Path target = EXPORT.toAbsolutePath().normalize();
        if (Files.isDirectory(target.getParent())) {
            Files.writeString(target, json, StandardCharsets.UTF_8);
        }
    }
}
