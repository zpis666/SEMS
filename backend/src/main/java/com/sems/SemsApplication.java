package com.sems;

import org.apache.ibatis.annotations.Mapper;
import org.mybatis.spring.annotation.MapperScan;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.boot.context.properties.ConfigurationPropertiesScan;

@SpringBootApplication
@MapperScan(value = {"com.sems.module.*.mapper", "com.sems.statemachine", "com.sems.stock", "com.sems.audit"},
        annotationClass = Mapper.class)
@ConfigurationPropertiesScan
public class SemsApplication {

    public static void main(String[] args) {
        SpringApplication.run(SemsApplication.class, args);
    }
}
