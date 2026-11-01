import { describe, expect, it } from 'vitest'
import { routes } from '@/router'

// 展平路由树，得到 [完整路径, 元信息] 列表（父路由的 roles 由调用方另行检查）
function flatten(records, parent = '') {
  return records.flatMap((record) => {
    const path = record.path.startsWith('/') ? record.path : `${parent}/${record.path}`.replace(/\/+/g, '/')
    const self = record.component || record.props ? [[path || '/', record.meta ?? {}]] : []
    return [...self, ...flatten(record.children ?? [], path)]
  })
}

const flat = flatten(routes)
const pages = flat.filter(([, meta]) => meta.pg)

// UT-FE：路由覆盖基线第 8 章 24 个页面（任务书 F1A 第 6 节）
describe('路由表', () => {
  it('PG-01 ~ PG-24 各一页，编号连续且不重复', () => {
    const ids = [...new Set(pages.map(([, meta]) => meta.pg))].sort()
    const expected = Array.from({ length: 24 }, (_, i) => `PG-${String(i + 1).padStart(2, '0')}`)
    expect(ids).toEqual(expected)
  })

  it('路径与基线第 8 章一致', () => {
    const paths = new Set(flat.map(([path]) => path))
    for (const path of [
      '/login',
      '/register',
      '/change-password',
      '/403',
      '/:pathMatch(.*)*',
      '/m/home',
      '/m/scan',
      '/m/bag/:bagCode',
      '/m/orders',
      '/m/orders/:orderNo',
      '/m/profile',
      '/station/workbench',
      '/station/stock',
      '/station/recycle',
      '/station/disinfect',
      '/station/maintenance',
      '/station/inventory',
      '/station/bags',
      '/station/orders',
      '/platform/dashboard',
      '/platform/users',
      '/platform/stations',
      '/platform/bags',
      '/platform/orders',
      '/platform/allocations',
      '/platform/audit-logs',
    ]) {
      expect(paths.has(path), path).toBe(true)
    }
  })

  it('三个父布局分别限定角色', () => {
    const byPath = Object.fromEntries(routes.map((r) => [r.path, r]))
    expect(byPath['/m'].meta.roles).toEqual(['USER'])
    expect(byPath['/station'].meta.roles).toEqual(['STATION_ADMIN'])
    expect(byPath['/platform'].meta.roles).toEqual(['PLATFORM_ADMIN'])
  })

  it('管理端子路由带侧栏图标名', () => {
    const adminPages = pages.filter(([path]) => path.startsWith('/station/') || path.startsWith('/platform/'))
    expect(adminPages).toHaveLength(15)
    for (const [, meta] of adminPages) {
      expect(typeof meta.icon).toBe('string')
      expect(meta.icon.length).toBeGreaterThan(0)
    }
  })

  it('公共页面标记为 public，业务页面需要登录', () => {
    const publicPaths = pages.filter(([, meta]) => meta.public).map(([path]) => path)
    expect(publicPaths.sort()).toEqual(['/:pathMatch(.*)*', '/403', '/login', '/register'].sort())
  })
})
