package com.sems.audit;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import com.sems.common.BizException;
import com.sems.common.ErrorCode;
import com.sems.common.PageResult;
import com.sems.config.SemsProperties;
import org.springframework.stereotype.Service;

/** 审计日志只读查询（A56）。只调用 selectPage，不提供任何写方法。 */
@Service
public class AuditQueryService {

    private final AuditLogMapper mapper;
    private final SemsProperties props;

    public AuditQueryService(AuditLogMapper mapper, SemsProperties props) {
        this.mapper = mapper;
        this.props = props;
    }

    public PageResult<AuditLogVO> list(AuditLogQuery query) {
        if (query.getBeginTime() != null && query.getEndTime() != null
                && !query.getBeginTime().isBefore(query.getEndTime())) {
            throw new BizException(ErrorCode.PARAM_INVALID, "开始时间须早于结束时间");
        }
        Page<AuditLogEntity> page = query.toPage(props.getPage().getMaxSize());
        LambdaQueryWrapper<AuditLogEntity> wrapper = new LambdaQueryWrapper<AuditLogEntity>()
                .eq(query.getModule() != null, AuditLogEntity::getModule, query.getModule())
                .eq(query.getAction() != null, AuditLogEntity::getAction, query.getAction())
                .eq(query.getResult() != null, AuditLogEntity::getResult,
                        query.getResult() == null ? null : query.getResult().name())
                .eq(query.getUserId() != null, AuditLogEntity::getUserId, query.getUserId())
                .ge(query.getBeginTime() != null, AuditLogEntity::getCreatedAt, query.getBeginTime())
                .lt(query.getEndTime() != null, AuditLogEntity::getCreatedAt, query.getEndTime())
                .orderByDesc(AuditLogEntity::getCreatedAt)
                .orderByDesc(AuditLogEntity::getId);
        mapper.selectPage(page, wrapper);
        return PageResult.of(page, page.getRecords().stream().map(AuditLogVO::from).toList());
    }
}
