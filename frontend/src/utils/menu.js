// 管理端侧栏菜单：从路由 meta 生成（title、icon 为 @element-plus/icons-vue 组件名），见 router/index.js
// 只取带 icon 的直接子路由，保证菜单与路由表一致，不在布局里重复维护菜单项。
export function menusUnder(router, prefix) {
  return router
    .getRoutes()
    .filter((record) => record.path.startsWith(`${prefix}/`) && record.meta?.icon && record.meta?.title)
    .map((record) => ({
      path: record.path,
      title: record.meta.title,
      icon: record.meta.icon,
    }))
}
