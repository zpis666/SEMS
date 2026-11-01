// 审计日志（基线 6 审计 1 个端点；路径以 AuditLogController 为准）
import http from '@/utils/request'

/** GET /audit-logs 审计日志查询。query: {module, action, result: SUCCESS|FAIL|DENIED, userId, beginTime, endTime（格式 yyyy-MM-dd HH:mm:ss）, pageNum, pageSize}，返回 PageResult<AuditLogVO> */
export function listAuditLogs(params, config) {
  return http.get('/audit-logs', { ...config, params })
}
