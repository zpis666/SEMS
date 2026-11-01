package com.sems.common;

import java.util.List;

/** 批量结果信封 data（SDS 6.4）。 */
public record BatchResult(int total, int success, int failed, List<BatchItem> items) {

    public static BatchResult of(List<BatchItem> items) {
        int ok = (int) items.stream().filter(BatchItem::success).count();
        return new BatchResult(items.size(), ok, items.size() - ok, List.copyOf(items));
    }
}
