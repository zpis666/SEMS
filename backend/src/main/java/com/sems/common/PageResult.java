package com.sems.common;

import com.baomidou.mybatisplus.core.metadata.IPage;

import java.util.List;

/** 分页响应（SDS 6.3）。 */
public record PageResult<T>(List<T> records, long total, long pageNum, long pageSize) {

    public static <T> PageResult<T> of(IPage<?> page, List<T> records) {
        return new PageResult<>(records, page.getTotal(), page.getCurrent(), page.getSize());
    }
}
