import { createRouter, createWebHistory } from 'vue-router'
import { useUserStore } from '@/stores/user'
import { scrollWhenReady } from '@/utils/scroll'
import { stageHandover, waitForStage } from '@/utils/stage'

// 路由表（基线第 8 章 24 个页面，PG-01~PG-24；SDS 10.2）
// 页面文件目前为占位，F1B/F2 只填内容、不改路由

// 公共（PG-01~PG-04）
const Login = () => import('@/views/common/Login.vue')
const Register = () => import('@/views/common/Register.vue')
const ChangePassword = () => import('@/views/common/ChangePassword.vue')
const ErrorPage = () => import('@/views/common/ErrorPage.vue')

// 用户端（PG-05~PG-09）
const UserLayout = () => import('@/layouts/UserLayout.vue')
const UserHome = () => import('@/views/user/Home.vue')
const ScanBorrow = () => import('@/views/user/ScanBorrow.vue') // /m/scan 与 /m/bag/:bagCode 共用
const UserOrders = () => import('@/views/user/Orders.vue')
const OrderDetail = () => import('@/views/user/OrderDetail.vue')
const Profile = () => import('@/views/user/Profile.vue')

// 站点端（PG-10~PG-17）
const StationLayout = () => import('@/layouts/StationLayout.vue')
const Workbench = () => import('@/views/station/Workbench.vue')
const StationStock = () => import('@/views/station/Stock.vue')
const StationRecycle = () => import('@/views/station/Recycle.vue')
const StationDisinfect = () => import('@/views/station/Disinfect.vue')
const StationMaintenance = () => import('@/views/station/Maintenance.vue')
const StationInventory = () => import('@/views/station/Inventory.vue')
const StationBags = () => import('@/views/station/Bags.vue')
const StationOrders = () => import('@/views/station/Orders.vue')

// 平台端（PG-18~PG-24）
const PlatformLayout = () => import('@/layouts/PlatformLayout.vue')
const Dashboard = () => import('@/views/platform/Dashboard.vue')
const PlatformUsers = () => import('@/views/platform/Users.vue')
const PlatformStations = () => import('@/views/platform/Stations.vue')
const PlatformBags = () => import('@/views/platform/Bags.vue')
const PlatformOrders = () => import('@/views/platform/Orders.vue')
const Allocations = () => import('@/views/platform/Allocations.vue')
const AuditLogs = () => import('@/views/platform/AuditLogs.vue')

// meta.icon 为 @element-plus/icons-vue 的组件名，供管理端侧栏生成菜单（F1B）
export const routes = [
  // 按角色重定向到各端首页；未登录或资料未加载时先去登录页，登录页再按已登录态跳转
  {
    path: '/',
    redirect: () => {
      const user = useUserStore()
      return user.profile ? user.homePath : '/login'
    },
  },

  { path: '/login', component: Login, meta: { public: true, title: '登录', pg: 'PG-01' } },
  { path: '/register', component: Register, meta: { public: true, title: '注册', pg: 'PG-02' } },
  { path: '/change-password', component: ChangePassword, meta: { title: '修改密码', pg: 'PG-03' } },
  { path: '/403', component: ErrorPage, props: { code: 403 }, meta: { public: true, title: '无权限', pg: 'PG-04' } },

  {
    path: '/m',
    component: UserLayout,
    meta: { roles: ['USER'] },
    children: [
      { path: '', redirect: '/m/home' },
      { path: 'home', component: UserHome, meta: { title: '首页', pg: 'PG-05' } },
      { path: 'scan', component: ScanBorrow, meta: { title: '扫码取袋', pg: 'PG-06' } },
      { path: 'bag/:bagCode', component: ScanBorrow, meta: { title: '扫码取袋', pg: 'PG-06' } },
      { path: 'orders', component: UserOrders, meta: { title: '我的订单', pg: 'PG-07' } },
      { path: 'orders/:orderNo', component: OrderDetail, meta: { title: '订单详情', pg: 'PG-08' } },
      { path: 'profile', component: Profile, meta: { title: '个人中心', pg: 'PG-09' } },
    ],
  },

  {
    path: '/station',
    component: StationLayout,
    meta: { roles: ['STATION_ADMIN'] },
    children: [
      { path: '', redirect: '/station/workbench' },
      { path: 'workbench', component: Workbench, meta: { title: '工作台', pg: 'PG-10', icon: 'DataBoard' } },
      { path: 'stock', component: StationStock, meta: { title: '出入库', pg: 'PG-11', icon: 'Box' } },
      { path: 'recycle', component: StationRecycle, meta: { title: '回收确认', pg: 'PG-12', icon: 'RefreshRight' } },
      { path: 'disinfect', component: StationDisinfect, meta: { title: '消毒登记', pg: 'PG-13', icon: 'MagicStick' } },
      { path: 'maintenance', component: StationMaintenance, meta: { title: '维修报废', pg: 'PG-14', icon: 'Tools' } },
      { path: 'inventory', component: StationInventory, meta: { title: '库存盘点', pg: 'PG-15', icon: 'DocumentChecked' } },
      { path: 'bags', component: StationBags, meta: { title: '本站袋台账', pg: 'PG-16', icon: 'Goods' } },
      { path: 'orders', component: StationOrders, meta: { title: '本站订单', pg: 'PG-17', icon: 'List' } },
    ],
  },

  {
    path: '/platform',
    component: PlatformLayout,
    meta: { roles: ['PLATFORM_ADMIN'] },
    children: [
      { path: '', redirect: '/platform/dashboard' },
      { path: 'dashboard', component: Dashboard, meta: { title: '数据看板', pg: 'PG-18', icon: 'DataAnalysis' } },
      { path: 'users', component: PlatformUsers, meta: { title: '用户管理', pg: 'PG-19', icon: 'User' } },
      { path: 'stations', component: PlatformStations, meta: { title: '站点管理', pg: 'PG-20', icon: 'OfficeBuilding' } },
      { path: 'bags', component: PlatformBags, meta: { title: '快递袋管理', pg: 'PG-21', icon: 'Box' } },
      { path: 'orders', component: PlatformOrders, meta: { title: '订单管理', pg: 'PG-22', icon: 'Tickets' } },
      { path: 'allocations', component: Allocations, meta: { title: '调拨管理', pg: 'PG-23', icon: 'Switch' } },
      { path: 'audit-logs', component: AuditLogs, meta: { title: '审计日志', pg: 'PG-24', icon: 'Document' } },
    ],
  },

  // 未匹配路径（404）；/403 与 404 共用 ErrorPage，文案由 code 决定
  { path: '/:pathMatch(.*)*', component: ErrorPage, props: { code: 404 }, meta: { public: true, title: '页面不存在', pg: 'PG-04' } },
]

const router = createRouter({
  history: createWebHistory(),
  routes,
  // 滚动（SDS 10.2）：进入新页面回到顶部；后退或前进恢复离开时的位置。
  // 与页面转场握手（utils/stage.js）：等新页面进 DOM 再滚，滚完再放行入场。
  async scrollBehavior(to, from, savedPosition) {
    // 无论走哪条分支，最后都要放行入场，否则新页面会一直藏着
    const handover = () => stageHandover()
    try {
      await waitForStage()
      if (savedPosition) {
        // 恢复位置时文档可能还不够高（列表数据未到），等能滚到位再滚；等不到就回到顶部
        const restored = await scrollWhenReady(savedPosition)
        return restored ? false : { top: 0 }
      }
      if (to.path === from.path) return false
      return { top: 0 }
    } finally {
      handover()
    }
  },
})

// 守卫（SDS 10.2）：未登录 → 登录页（带 redirect）；刷新后补齐资料；强制改密；角色校验
router.beforeEach(async (to) => {
  const user = useUserStore()

  if (to.meta.public) {
    // 已登录访问登录页时直接去角色首页
    if (to.path === '/login' && user.token) {
      if (!user.profile) {
        try {
          await user.fetchMe()
        } catch {
          user.clear()
          return true
        }
      }
      return user.homePath
    }
    return true
  }

  if (!user.token) return { path: '/login', query: { redirect: to.fullPath } }

  if (!user.profile) {
    try {
      await user.fetchMe()
    } catch {
      user.clear()
      return { path: '/login', query: { redirect: to.fullPath } }
    }
  }

  if (user.profile.mustChangePassword && to.path !== '/change-password') {
    return '/change-password'
  }

  const roles = to.matched.flatMap((record) => record.meta.roles ?? [])
  if (roles.length && !roles.includes(user.profile.role)) return '/403'

  return true
})

router.afterEach((to) => {
  document.title = to.meta.title ? `${to.meta.title} - SEMS` : 'SEMS 共享快递袋'
})

export default router
