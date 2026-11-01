package com.sems.integration;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.web.client.TestRestTemplate;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;

import static org.assertj.core.api.Assertions.assertThat;

class HealthIT extends AbstractIT {

    @Autowired
    private TestRestTemplate rest;

    @Autowired
    private JdbcTemplate jdbc;

    @Test
    void healthReturnsExactlyUpStatus() {
        ResponseEntity<String> response = rest.getForEntity("/api/health", String.class);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(response.getBody()).isEqualTo("{\"status\":\"UP\"}");
    }

    @Test
    void seedDataFromV2IsPresent() {
        Integer stations = jdbc.queryForObject(
                "SELECT COUNT(*) FROM station WHERE station_code IN ('ST001', 'ST002')", Integer.class);
        assertThat(stations).isEqualTo(2);

        // 平台管理员 1、站管 2（均绑定站点）、演示用户 1
        Integer stationAdmins = jdbc.queryForObject(
                "SELECT COUNT(*) FROM sys_user WHERE role = 'STATION_ADMIN' AND station_id IS NOT NULL "
                        + "AND phone IN ('13800000001', '13800000002')", Integer.class);
        assertThat(stationAdmins).isEqualTo(2);

        Integer accounts = jdbc.queryForObject(
                "SELECT COUNT(*) FROM sys_user WHERE phone IN "
                        + "('13800000000', '13800000001', '13800000002', '13900000001')", Integer.class);
        assertThat(accounts).isEqualTo(4);
    }
}
