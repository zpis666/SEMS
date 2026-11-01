package com.sems.common;

import com.sems.audit.AuditService;
import com.sems.config.SemsProperties;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.stereotype.Component;
import org.springframework.web.context.request.RequestContextHolder;
import org.springframework.web.context.request.ServletRequestAttributes;

import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Optional;
import java.util.function.Function;

/**
 * 扫码批量接口的公共骨架（SDS 6.4）。逐袋独立执行，单只失败不影响其余；
 * 每只袋的事务由 perBag 自身保证。
 */
@Component
public class BatchExecutor {

    private final SemsProperties props;
    private final AuditService auditService;

    public BatchExecutor(SemsProperties props, AuditService auditService) {
        this.props = props;
        this.auditService = auditService;
    }

    /** 请求级校验：空、超 C-07、重复、格式或校验位非法，整单 3001，不处理任何袋。 */
    public void validateCodes(List<String> bagCodes) {
        if (bagCodes == null || bagCodes.isEmpty()) {
            throw new BizException(ErrorCode.PARAM_INVALID, "袋码清单不能为空");
        }
        if (bagCodes.size() > props.getBatch().getMaxSize()) {
            throw new BizException(ErrorCode.PARAM_INVALID,
                    "单次提交不能超过 " + props.getBatch().getMaxSize() + " 只");
        }
        var seen = new HashSet<String>();
        for (String code : bagCodes) {
            if (!BagCodeUtils.isValid(code)) {
                throw new BizException(ErrorCode.PARAM_INVALID, "袋码格式或校验位不正确");
            }
            if (!seen.add(code)) {
                throw new BizException(ErrorCode.PARAM_INVALID, "袋码清单中存在重复袋码");
            }
        }
    }

    /**
     * 逐袋执行。BizException 收集为失败条目；安全事件（4001、2002 等）按袋写 DENIED 审计（SDS 7.6.2）。
     */
    public BatchResult run(List<String> bagCodes, Function<String, ?> perBag) {
        var items = new ArrayList<BatchItem>(bagCodes.size());
        for (String bagCode : bagCodes) {
            try {
                perBag.apply(bagCode);
                items.add(new BatchItem(bagCode, true, ErrorCode.SUCCESS.getCode(), "success"));
            } catch (BizException e) {
                ErrorCode ec = e.getErrorCode();
                if (ec.isSecurityEvent()) {
                    currentRequest().ifPresent(req -> auditService.recordSecurityDenied(req, ec, bagCode));
                }
                items.add(new BatchItem(bagCode, false, ec.getCode(), e.getMessage()));
            }
        }
        return BatchResult.of(items);
    }

    private static Optional<HttpServletRequest> currentRequest() {
        if (RequestContextHolder.getRequestAttributes() instanceof ServletRequestAttributes attrs) {
            return Optional.of(attrs.getRequest());
        }
        return Optional.empty();
    }
}
