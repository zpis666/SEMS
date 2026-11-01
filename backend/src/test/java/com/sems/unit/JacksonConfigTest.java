package com.sems.unit;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.sems.config.JacksonConfig;
import org.junit.jupiter.api.Test;
import org.springframework.http.converter.json.Jackson2ObjectMapperBuilder;

import java.time.LocalDateTime;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class JacksonConfigTest {

    private final ObjectMapper mapper = mapper();

    @Test
    void serializesLocalDateTimeWithSemsPattern() throws Exception {
        String json = mapper.writeValueAsString(new Holder(LocalDateTime.of(2026, 11, 1, 10, 30, 5)));

        assertThat(json).isEqualTo("{\"at\":\"2026-11-01 10:30:05\"}");
    }

    @Test
    void deserializesLocalDateTimeWithSamePattern() throws Exception {
        Holder holder = mapper.readValue("{\"at\":\"2026-11-01 10:30:05\"}", Holder.class);

        assertThat(holder.at()).isEqualTo(LocalDateTime.of(2026, 11, 1, 10, 30, 5));
    }

    @Test
    void rejectsIsoLocalDateTimeInRequestBody() {
        assertThatThrownBy(() -> mapper.readValue("{\"at\":\"2026-11-01T10:30:05\"}", Holder.class))
                .isInstanceOf(Exception.class);
    }

    record Holder(LocalDateTime at) {
    }

    private static ObjectMapper mapper() {
        var builder = Jackson2ObjectMapperBuilder.json();
        new JacksonConfig().localDateTimeCustomizer().customize(builder);
        return builder.build();
    }
}
