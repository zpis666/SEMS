package com.sems.integration;

import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.testcontainers.containers.GenericContainer;
import org.testcontainers.containers.MySQLContainer;
import org.testcontainers.utility.MountableFile;

import java.nio.file.Path;

/**
 * 集成测试基座：Testcontainers 的 MySQL 8.0 与 Redis 7 为 JVM 内单例，所有 IT 共享。
 * 建表与种子数据直接复用 deploy/sql 中的脚本，不在测试里另写一份。
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@ActiveProfiles("test")
public abstract class AbstractIT {

    private static final MySQLContainer<?> MYSQL = new MySQLContainer<>("mysql:8.0")
            .withDatabaseName("sems")
            // 与 deploy/docker/docker-compose.yml 的 MySQL 启动参数一致，使 CURRENT_TIMESTAMP 按 +08:00 写入
            .withCommand("--character-set-server=utf8mb4", "--collation-server=utf8mb4_0900_ai_ci",
                    "--default-time-zone=+08:00")
            .withCopyFileToContainer(MountableFile.forHostPath(sqlScript("V1__init_schema.sql")),
                    "/docker-entrypoint-initdb.d/01-V1__init_schema.sql")
            .withCopyFileToContainer(MountableFile.forHostPath(sqlScript("V2__init_data.sql")),
                    "/docker-entrypoint-initdb.d/02-V2__init_data.sql");

    private static final GenericContainer<?> REDIS = new GenericContainer<>("redis:7")
            .withExposedPorts(6379);

    static {
        MYSQL.start();
        REDIS.start();
    }

    @DynamicPropertySource
    static void registerInfrastructure(DynamicPropertyRegistry registry) {
        registry.add("spring.datasource.url", () -> "jdbc:mysql://" + MYSQL.getHost() + ":"
                + MYSQL.getMappedPort(3306) + "/sems?useSSL=false&allowPublicKeyRetrieval=true"
                + "&serverTimezone=Asia/Shanghai&characterEncoding=utf8");
        registry.add("spring.datasource.username", MYSQL::getUsername);
        registry.add("spring.datasource.password", MYSQL::getPassword);
        registry.add("spring.data.redis.host", REDIS::getHost);
        registry.add("spring.data.redis.port", () -> REDIS.getMappedPort(6379));
    }

    /** 测试工作目录为 backend/，脚本位于上级的 deploy/sql。 */
    private static Path sqlScript(String name) {
        return Path.of("..", "deploy", "sql", name).toAbsolutePath().normalize();
    }
}
