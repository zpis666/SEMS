package com.sems.common;

import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import jakarta.validation.constraints.Min;
import lombok.Data;

/** 分页请求（SDS 6.3）。pageSize 上限 C-09 由 toPage 校验。 */
@Data
public class PageQuery {

    @Min(value = 1, message = "页码须不小于 1")
    private Integer pageNum = 1;

    @Min(value = 1, message = "每页条数须不小于 1")
    private Integer pageSize = 10;

    static final int DEFAULT_PAGE_NUM = 1;
    static final int DEFAULT_PAGE_SIZE = 10;

    /**
     * 转为 MyBatis-Plus 分页对象。null（如 ?pageSize=）取默认值；
     * 越界在此兜底抛 3001，防止调用方漏写 @Valid。
     */
    public <T> Page<T> toPage(int max) {
        int num = pageNum == null ? DEFAULT_PAGE_NUM : pageNum;
        int size = pageSize == null ? DEFAULT_PAGE_SIZE : pageSize;
        if (num < 1) {
            throw new BizException(ErrorCode.PARAM_INVALID, "页码须不小于 1");
        }
        if (size < 1) {
            throw new BizException(ErrorCode.PARAM_INVALID, "每页条数须不小于 1");
        }
        if (size > max) {
            throw new BizException(ErrorCode.PARAM_INVALID, "每页条数不能超过 " + max);
        }
        return new Page<>(num, size);
    }
}
