package com.sems.common;

import com.sems.audit.AuditService;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.ConstraintViolationException;
import lombok.extern.slf4j.Slf4j;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.validation.BindException;
import org.springframework.validation.FieldError;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.MissingServletRequestParameterException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.HttpMediaTypeNotSupportedException;
import org.springframework.web.HttpRequestMethodNotSupportedException;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException;
import org.springframework.web.servlet.resource.NoResourceFoundException;

/** 统一异常输出（SDS 6.6）。5000 不返回堆栈，服务端记录完整堆栈。 */
@Slf4j
@RestControllerAdvice
public class GlobalExceptionHandler {

    private static final String PARAM_MESSAGE = "参数校验失败";

    private final AuditService auditService;

    public GlobalExceptionHandler(AuditService auditService) {
        this.auditService = auditService;
    }

    @ExceptionHandler(BizException.class)
    public ResponseEntity<Result<Void>> onBiz(BizException e, HttpServletRequest req) {
        ErrorCode ec = e.getErrorCode();
        if (ec.isSecurityEvent()) {
            auditService.recordSecurityDenied(req, ec, e.getMessage());
        }
        return ResponseEntity.status(ec.getHttpStatus()).body(Result.fail(ec, e.getMessage()));
    }

    @ExceptionHandler({
            MethodArgumentNotValidException.class,
            BindException.class
    })
    public ResponseEntity<Result<Void>> onBindingError(Exception e) {
        String message = PARAM_MESSAGE;
        if (e instanceof MethodArgumentNotValidException manve) {
            message = firstFieldMessage(manve.getBindingResult().getFieldError());
        } else if (e instanceof BindException be) {
            message = firstFieldMessage(be.getBindingResult().getFieldError());
        }
        return paramInvalid(message);
    }

    @ExceptionHandler(ConstraintViolationException.class)
    public ResponseEntity<Result<Void>> onConstraintViolation(ConstraintViolationException e) {
        String message = e.getConstraintViolations().stream()
                .findFirst()
                .map(v -> v.getMessage())
                .orElse(PARAM_MESSAGE);
        return paramInvalid(message);
    }

    @ExceptionHandler({
            HttpMessageNotReadableException.class,
            MethodArgumentTypeMismatchException.class,
            MissingServletRequestParameterException.class,
            HttpRequestMethodNotSupportedException.class,
            HttpMediaTypeNotSupportedException.class
    })
    public ResponseEntity<Result<Void>> onRequestShapeError(Exception e) {
        return paramInvalid(PARAM_MESSAGE);
    }

    @ExceptionHandler(NoResourceFoundException.class)
    public ResponseEntity<Result<Void>> onNoResource(NoResourceFoundException e) {
        return ResponseEntity.status(HttpStatus.NOT_FOUND)
                .body(Result.fail(ErrorCode.NOT_FOUND, ErrorCode.NOT_FOUND.getDefaultMessage()));
    }

    @ExceptionHandler(DuplicateKeyException.class)
    public ResponseEntity<Result<Void>> onDuplicateKey(DuplicateKeyException e) {
        return ResponseEntity.status(ErrorCode.ALREADY_EXISTS.getHttpStatus())
                .body(Result.fail(ErrorCode.ALREADY_EXISTS, ErrorCode.ALREADY_EXISTS.getDefaultMessage()));
    }

    @ExceptionHandler(Exception.class)
    public ResponseEntity<Result<Void>> onUnexpected(Exception e) {
        log.error("未处理异常", e);
        return ResponseEntity.status(ErrorCode.INTERNAL_ERROR.getHttpStatus())
                .body(Result.fail(ErrorCode.INTERNAL_ERROR, ErrorCode.INTERNAL_ERROR.getDefaultMessage()));
    }

    private static ResponseEntity<Result<Void>> paramInvalid(String message) {
        return ResponseEntity.status(ErrorCode.PARAM_INVALID.getHttpStatus())
                .body(Result.fail(ErrorCode.PARAM_INVALID, message));
    }

    private static String firstFieldMessage(FieldError error) {
        if (error == null) {
            return PARAM_MESSAGE;
        }
        if (error.isBindingFailure()) {
            return typeMismatchMessage(error.getField());
        }
        return error.getDefaultMessage() == null ? PARAM_MESSAGE : error.getDefaultMessage();
    }

    /**
     * 类型转换失败只回显 DTO 属性名：去掉下标与映射键，不回显输入值，也不含 Java 类型名（D-SEC-03）。
     */
    private static String typeMismatchMessage(String field) {
        String name = field == null ? "" : field.replaceAll("\\[[^\\]]*\\]", "");
        return name.isBlank() ? PARAM_MESSAGE : "参数 " + name + " 格式不正确";
    }
}
