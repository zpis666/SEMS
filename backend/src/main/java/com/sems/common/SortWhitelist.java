package com.sems.common;

import com.baomidou.mybatisplus.core.metadata.OrderItem;

import java.util.Locale;
import java.util.Map;

/**
 * 排序字段白名单（SDS 9.4）。orderBy 形如 "field,asc|desc"；只返回白名单中的列常量，杜绝注入。
 * 未传时默认 created_at 倒序；字段或方向不合法 → 3001。
 */
public final class SortWhitelist {

    private SortWhitelist() {
    }

    /** @param allowed 前端字段名 → 列名 */
    public static OrderItem resolve(String orderBy, Map<String, String> allowed) {
        if (orderBy == null || orderBy.isBlank()) {
            return OrderItem.desc("created_at");
        }
        String[] parts = orderBy.split(",", -1);
        String column = allowed.get(parts[0].trim());
        String dir = parts.length > 1 ? parts[1].trim().toLowerCase(Locale.ROOT) : "asc";
        if (column == null || parts.length > 2 || !(dir.equals("asc") || dir.equals("desc"))) {
            throw new BizException(ErrorCode.PARAM_INVALID, "排序字段不合法");
        }
        return dir.equals("asc") ? OrderItem.asc(column) : OrderItem.desc(column);
    }
}
