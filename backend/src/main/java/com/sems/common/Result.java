package com.sems.common;

/** 统一响应（SDS 6.2）。data 为 null 时由 Jackson non_null 省略。 */
public record Result<T>(int code, String message, T data) {

    public static <T> Result<T> ok(T data) {
        return new Result<>(0, "success", data);
    }

    public static Result<Void> fail(ErrorCode ec, String msg) {
        return new Result<>(ec.getCode(), msg, null);
    }
}
