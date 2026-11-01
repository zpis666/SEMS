import { describe, expect, it } from 'vitest'
import { createMemoryHistory, createRouter } from 'vue-router'
import { menusUnder } from '@/utils/menu'

// 侧栏菜单从路由 meta 生成：只取带 icon 与 title 的直接子路由，顺序与路由表一致
const Stub = { render: () => null }

function buildRouter() {
  return createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/login', component: Stub, meta: { public: true, title: '登录' } },
      {
        path: '/station',
        component: Stub,
        meta: { roles: ['STATION_ADMIN'] },
        children: [
          { path: '', redirect: '/station/workbench' },
          { path: 'workbench', component: Stub, meta: { title: '工作台', pg: 'PG-10', icon: 'DataBoard' } },
          { path: 'stock', component: Stub, meta: { title: '出入库', pg: 'PG-11', icon: 'Box' } },
          { path: 'hidden', component: Stub, meta: { title: '无图标页面' } },
        ],
      },
    ],
  })
}

describe('menusUnder', () => {
  it('按路由顺序返回带图标的子路由，忽略无图标与重定向记录', () => {
    const menus = menusUnder(buildRouter(), '/station')
    expect(menus).toEqual([
      { path: '/station/workbench', title: '工作台', icon: 'DataBoard' },
      { path: '/station/stock', title: '出入库', icon: 'Box' },
    ])
  })

  it('其他前缀不混入', () => {
    expect(menusUnder(buildRouter(), '/platform')).toEqual([])
  })
})
