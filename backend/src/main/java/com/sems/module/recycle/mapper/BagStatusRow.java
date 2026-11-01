package com.sems.module.recycle.mapper;

import lombok.Data;

/** 袋的 id 与状态（回收入口据此选择事件）。 */
@Data
public class BagStatusRow {

    private Long id;
    private String status;
}
