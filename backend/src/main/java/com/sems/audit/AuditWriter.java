package com.sems.audit;

import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/**
 * 审计落库。独立成 Bean 是为了让 REQUIRES_NEW 经代理生效（同类自调用不走代理）。
 * CallerRunsPolicy 在调用方线程执行时，也不会并入业务事务（SDS 7.6.5）。
 */
@Component
public class AuditWriter {

    private final AuditLogMapper mapper;

    public AuditWriter(AuditLogMapper mapper) {
        this.mapper = mapper;
    }

    @Transactional(propagation = Propagation.REQUIRES_NEW)
    public void write(AuditEvent event) {
        var entity = new AuditLogEntity();
        entity.setUserId(event.userId());
        entity.setRole(event.role());
        entity.setModule(event.module());
        entity.setAction(event.action());
        entity.setTarget(event.target());
        entity.setHttpMethod(event.httpMethod());
        entity.setRequestUri(event.requestUri());
        entity.setParamsMasked(event.paramsMasked());
        entity.setResult(event.result().name());
        entity.setErrorCode(event.errorCode());
        entity.setIp(event.ip());
        entity.setUserAgent(event.userAgent());
        entity.setCostMs((int) Math.min(event.costMs(), Integer.MAX_VALUE));
        // created_at / updated_at 不由应用设置，交给 DB 默认值（两者同一时刻，恒等）
        mapper.insert(entity);
    }
}
