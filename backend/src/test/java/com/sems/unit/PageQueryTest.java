package com.sems.unit;

import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import com.sems.common.BizException;
import com.sems.common.ErrorCode;
import com.sems.common.PageQuery;
import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class PageQueryTest {

    @Test
    void defaultsToFirstPageOfTen() {
        Page<Object> page = new PageQuery().toPage(100);

        assertThat(page.getCurrent()).isEqualTo(1);
        assertThat(page.getSize()).isEqualTo(10);
    }

    @Test
    void nullParamsFallBackToDefaults() {
        var query = new PageQuery();
        query.setPageNum(null);
        query.setPageSize(null);

        Page<Object> page = query.toPage(100);

        assertThat(page.getCurrent()).isEqualTo(1);
        assertThat(page.getSize()).isEqualTo(10);
    }

    @Test
    void keepsValidValues() {
        var query = new PageQuery();
        query.setPageNum(3);
        query.setPageSize(100);

        Page<Object> page = query.toPage(100);

        assertThat(page.getCurrent()).isEqualTo(3);
        assertThat(page.getSize()).isEqualTo(100);
    }

    @Test
    void rejectsPageNumBelowOne() {
        var query = new PageQuery();
        query.setPageNum(0);

        assertInvalid(query);
    }

    @Test
    void rejectsPageSizeBelowOne() {
        var query = new PageQuery();
        query.setPageSize(0);

        assertInvalid(query);
    }

    @Test
    void rejectsPageSizeAboveMax() {
        var query = new PageQuery();
        query.setPageSize(101);

        assertThatThrownBy(() -> query.toPage(100))
                .isInstanceOfSatisfying(BizException.class,
                        e -> assertThat(e.getErrorCode()).isEqualTo(ErrorCode.PARAM_INVALID));
    }

    private static void assertInvalid(PageQuery query) {
        assertThatThrownBy(() -> query.toPage(100))
                .isInstanceOfSatisfying(BizException.class,
                        e -> assertThat(e.getErrorCode()).isEqualTo(ErrorCode.PARAM_INVALID));
    }
}
