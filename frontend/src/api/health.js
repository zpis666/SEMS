// 健康检查（基线 6：GET /api/health，不在 /api/v1 下，不走统一 Result 包裹）
import http from '@/utils/request'

/** GET /api/health 只返回 {status: 'UP'} */
export function getHealth(config) {
  return http.get('/health', { ...config, baseURL: '/api', raw: true })
}
