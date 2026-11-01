package com.sems.unit;

import org.junit.jupiter.api.Test;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.regex.Pattern;
import java.util.stream.Stream;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * 源码级安全扫描（基线 10 节）：SQL 注入的构造方式、客户端 IP 的取值方式。
 * 工作目录为 backend，扫描的是生产代码与 MyBatis 映射文件。
 */
class SourceScanTest {

    private static final Path JAVA_ROOT = Path.of("src/main/java");
    private static final Path MAPPER_ROOT = Path.of("src/main/resources/mapper");

    /** 注解式 SQL：@Select/@Update/@Insert/@Delete 及其 *Provider 变体。 */
    private static final Pattern SQL_ANNOTATION = Pattern.compile("@(Select|Update|Insert|Delete)\\w*\\b");
    /** 注释行（块注释内容、行注释、Javadoc 行）不参与扫描。 */
    private static final Pattern COMMENT_LINE = Pattern.compile("^\\s*(//|/\\*|\\*)");

    @Test
    void mapperXmlNeverInterpolatesWithDollarBrace() throws IOException {
        List<Path> xml = listFiles(MAPPER_ROOT, ".xml");

        assertThat(xml).isNotEmpty();
        assertThat(violations(xml, "${", false)).isEmpty();
    }

    @Test
    void sqlAnnotationsNeverInterpolateWithDollarBrace() throws IOException {
        List<Path> java = listFiles(JAVA_ROOT, ".java");

        assertThat(java).isNotEmpty();
        List<String> hits = new ArrayList<>();
        for (Path file : java) {
            List<String> lines = Files.readAllLines(file, StandardCharsets.UTF_8);
            for (int i = 0; i < lines.size(); i++) {
                String line = lines.get(i);
                if (SQL_ANNOTATION.matcher(line).find() && line.contains("${")) {
                    hits.add(file + ":" + (i + 1));
                }
            }
        }
        assertThat(hits).isEmpty();
    }

    @Test
    void productionCodeNeverReadsXForwardedFor() throws IOException {
        List<Path> java = listFiles(JAVA_ROOT, ".java");

        assertThat(java).isNotEmpty();
        assertThat(violations(java, "x-forwarded-for", true)).isEmpty();
    }

    private static List<String> violations(List<Path> files, String needle, boolean ignoreCase) throws IOException {
        List<String> hits = new ArrayList<>();
        for (Path file : files) {
            List<String> lines = Files.readAllLines(file, StandardCharsets.UTF_8);
            for (int i = 0; i < lines.size(); i++) {
                String line = lines.get(i);
                if (COMMENT_LINE.matcher(line).find()) {
                    continue;
                }
                String haystack = ignoreCase ? line.toLowerCase(Locale.ROOT) : line;
                String target = ignoreCase ? needle.toLowerCase(Locale.ROOT) : needle;
                if (haystack.contains(target)) {
                    hits.add(file + ":" + (i + 1));
                }
            }
        }
        return hits;
    }

    private static List<Path> listFiles(Path root, String suffix) throws IOException {
        try (Stream<Path> s = Files.walk(root)) {
            return s.filter(Files::isRegularFile)
                    .filter(p -> p.getFileName().toString().endsWith(suffix))
                    .toList();
        }
    }
}
