package com.sems.common;

import org.springframework.http.HttpStatus;

/** 错误码（基线第 7 章，唯一权威）。HTTP 状态由此枚举唯一决定（SDS 6.5）。 */
public enum ErrorCode {

    SUCCESS(0, HttpStatus.OK, "success"),
    UNAUTHORIZED(1001, HttpStatus.UNAUTHORIZED, "未登录或令牌无效"),
    BAD_CREDENTIALS(1002, HttpStatus.UNAUTHORIZED, "手机号或密码错误"),
    ACCOUNT_LOCKED(1003, HttpStatus.UNAUTHORIZED, "账号已锁定"),
    CAPTCHA_INVALID(1004, HttpStatus.BAD_REQUEST, "验证码错误或已过期"),
    ACCOUNT_DISABLED(1005, HttpStatus.UNAUTHORIZED, "账号已禁用"),
    MUST_CHANGE_PASSWORD(1006, HttpStatus.FORBIDDEN, "须先修改初始密码"),
    FORBIDDEN_ROLE(2001, HttpStatus.FORBIDDEN, "无操作权限"),
    FORBIDDEN_DATA(2002, HttpStatus.FORBIDDEN, "无数据权限"),
    PARAM_INVALID(3001, HttpStatus.BAD_REQUEST, "参数校验失败"),
    NOT_FOUND(3002, HttpStatus.NOT_FOUND, "资源不存在"),
    ALREADY_EXISTS(3003, HttpStatus.CONFLICT, "数据已存在"),
    ILLEGAL_TRANSITION(4001, HttpStatus.CONFLICT, "袋当前状态不允许该操作"),
    CONCURRENT_CONFLICT(4002, HttpStatus.CONFLICT, "并发冲突，袋已被他人处理"),
    STOCK_INSUFFICIENT(4003, HttpStatus.CONFLICT, "站点可用库存不足"),
    HOLDING_LIMIT(4004, HttpStatus.CONFLICT, "在持袋数已达上限"),
    ORDER_STATUS_INVALID(4005, HttpStatus.CONFLICT, "订单状态不允许该操作"),
    MAX_USE_REACHED(4006, HttpStatus.CONFLICT, "复用次数已达上限，须报废"),
    TRACKING_NO_DUPLICATE(4007, HttpStatus.CONFLICT, "运单号重复"),
    ALLOCATION_INVALID(4008, HttpStatus.CONFLICT, "调拨单状态或明细不允许该操作"),
    STATION_DISABLED(4009, HttpStatus.CONFLICT, "站点已停用"),
    LOST_TIME_NOT_REACHED(4010, HttpStatus.CONFLICT, "未达到确认遗失的时限"),
    STATION_HAS_OPEN_BAGS(4011, HttpStatus.CONFLICT, "站点存在未结袋，不能停用"),
    TOO_MANY_REQUESTS(5001, HttpStatus.TOO_MANY_REQUESTS, "请求过于频繁"),
    INTERNAL_ERROR(5000, HttpStatus.INTERNAL_SERVER_ERROR, "系统内部错误");

    private final int code;
    private final HttpStatus httpStatus;
    private final String defaultMessage;

    ErrorCode(int code, HttpStatus httpStatus, String defaultMessage) {
        this.code = code;
        this.httpStatus = httpStatus;
        this.defaultMessage = defaultMessage;
    }

    public int getCode() {
        return code;
    }

    public HttpStatus getHttpStatus() {
        return httpStatus;
    }

    public String getDefaultMessage() {
        return defaultMessage;
    }

    /** 安全事件：必须写审计，result 固定为 DENIED（基线第 7 章）。 */
    public boolean isSecurityEvent() {
        return code == 1001 || code == 2001 || code == 2002 || code == 4001;
    }
}
