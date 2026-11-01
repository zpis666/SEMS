package com.sems.common;

/** 批量结果的单袋条目（SDS 6.4）。 */
public record BatchItem(String bagCode, boolean success, int code, String message) {
}
