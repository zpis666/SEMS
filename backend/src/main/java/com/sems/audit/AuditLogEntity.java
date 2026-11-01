package com.sems.audit;

import com.baomidou.mybatisplus.annotation.IdType;
import com.baomidou.mybatisplus.annotation.TableId;
import com.baomidou.mybatisplus.annotation.TableName;
import lombok.Data;

import java.time.LocalDateTime;

/** 审计日志（表 audit_log，应用账号仅 INSERT、SELECT）。 */
@Data
@TableName("audit_log")
public class AuditLogEntity {

    @TableId(type = IdType.AUTO)
    private Long id;
    private Long userId;
    private String role;
    private String module;
    private String action;
    private String target;
    private String httpMethod;
    private String requestUri;
    private String paramsMasked;
    private String result;
    private Integer errorCode;
    private String ip;
    private String userAgent;
    private Integer costMs;
    private LocalDateTime createdAt;
    private LocalDateTime updatedAt;
}
