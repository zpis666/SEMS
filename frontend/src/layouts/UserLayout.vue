<script setup>
import { computed, onMounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ArrowLeft, Camera, HomeFilled, Tickets, User } from '@element-plus/icons-vue'
import RouteStage from '@/components/RouteStage.vue'
import { useUserStore } from '@/stores/user'
import { useWsStore } from '@/stores/ws'

// 用户端布局（PG-05~PG-09，手机优先，视觉规范第 4 节）：
// 顶部标题栏（非一级页显示返回）+ 内容 + 底部标签栏（首页 / 扫码（居中凸起）/ 订单 / 我的）。
// 桌面宽度下内容与标签栏居中，最大宽度 480px。
const LEVEL_ONE = ['/m/home', '/m/scan', '/m/orders', '/m/profile']

const route = useRoute()
const router = useRouter()
const user = useUserStore()
const ws = useWsStore()

const title = computed(() => route.meta?.title ?? '')
const isLevelOne = computed(() => LEVEL_ONE.includes(route.path))
// 订单详情归入"订单"标签；扫码落地页 /m/bag/:bagCode 归入"扫码"
const isHome = computed(() => route.path === '/m/home')
const isOrders = computed(() => route.path.startsWith('/m/orders'))
const isProfile = computed(() => route.path.startsWith('/m/profile'))
const isScan = computed(() => route.path.startsWith('/m/scan') || route.path.startsWith('/m/bag/'))

function goBack() {
  // 扫码落地页可能是直接打开的，没有可返回的历史时回首页
  if (window.history.length > 1) router.back()
  else router.replace({ path: '/m/home' })
}

onMounted(() => {
  if (user.token) ws.connect(user.token)
})
</script>

<template>
  <div class="sems-user-app">
    <header class="sems-user-app__bar">
      <button
        v-if="!isLevelOne"
        type="button"
        class="sems-user-app__back"
        aria-label="返回"
        @click="goBack"
      >
        <el-icon :size="20">
          <ArrowLeft />
        </el-icon>
      </button>
      <h1 class="sems-user-app__title">
        {{ title }}
      </h1>
    </header>

    <main class="sems-user-app__content">
      <RouteStage />
    </main>

    <nav
      class="sems-tabbar"
      aria-label="主导航"
    >
      <router-link
        to="/m/home"
        class="sems-tabbar__item"
        :class="{ 'is-active': isHome }"
        :aria-current="isHome ? 'page' : undefined"
      >
        <el-icon :size="22">
          <HomeFilled />
        </el-icon>
        <span>首页</span>
      </router-link>
      <router-link
        to="/m/scan"
        class="sems-tabbar__item sems-tabbar__item--scan"
        :class="{ 'is-active': isScan }"
        :aria-current="isScan ? 'page' : undefined"
      >
        <span class="sems-tabbar__scan-btn">
          <el-icon :size="24">
            <Camera />
          </el-icon>
        </span>
        <span>扫码</span>
      </router-link>
      <router-link
        to="/m/orders"
        class="sems-tabbar__item"
        :class="{ 'is-active': isOrders }"
        :aria-current="isOrders ? 'page' : undefined"
      >
        <el-icon :size="22">
          <Tickets />
        </el-icon>
        <span>订单</span>
      </router-link>
      <router-link
        to="/m/profile"
        class="sems-tabbar__item"
        :class="{ 'is-active': isProfile }"
        :aria-current="isProfile ? 'page' : undefined"
      >
        <el-icon :size="22">
          <User />
        </el-icon>
        <span>我的</span>
      </router-link>
    </nav>
  </div>
</template>

<style scoped>
.sems-user-app {
  position: relative;
  display: flex;
  flex-direction: column;
  max-width: 480px;
  min-width: 0;
  min-height: 100vh;
  margin: 0 auto;
  font-size: 15px;
  line-height: var(--sems-leading);
  color: var(--sems-text-primary);
  background-color: var(--sems-bg-page);
}

/* 顶部标题栏：48px 白底，二级页左侧 44px 返回箭头，标题居中不压住箭头 */
.sems-user-app__bar {
  position: sticky;
  top: 0;
  z-index: 10;
  display: flex;
  align-items: center;
  justify-content: center;
  height: 48px;
  padding: 0 48px;
  background-color: var(--sems-bg-card);
  border-bottom: 1px solid var(--sems-border);
}

.sems-user-app__back {
  position: absolute;
  top: 2px;
  left: 4px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 44px;
  height: 44px;
  padding: 0;
  border: 0;
  border-radius: var(--sems-radius-md);
  background: none;
  color: var(--sems-text-primary);
  cursor: pointer;
  transition:
    background-color var(--sems-dur-fast) var(--sems-ease-control),
    color var(--sems-dur-fast) var(--sems-ease-control);
}

.sems-user-app__back:hover {
  background-color: var(--sems-bg-tint);
  color: var(--sems-color-primary);
}

.sems-user-app__back:focus-visible {
  outline: 2px solid var(--sems-color-primary);
  outline-offset: -2px;
}

.sems-user-app__title {
  margin: 0;
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: var(--sems-text-lg);
  font-weight: 600;
  line-height: var(--sems-leading-snug);
  letter-spacing: -0.01em;
  color: var(--sems-text-primary);
}

/* 内容区左右 16px；底部留出标签栏与扫码按钮凸起的空间 */
.sems-user-app__content {
  flex: 1;
  box-sizing: border-box;
  min-width: 0;
  width: 100%;
  padding: var(--sems-space-4) var(--sems-space-4)
    calc(var(--sems-tabbar-height) + var(--sems-space-6) + env(safe-area-inset-bottom));
}

.sems-tabbar {
  position: fixed;
  bottom: 0;
  left: 50%;
  z-index: 20;
  display: flex;
  align-items: stretch;
  box-sizing: border-box;
  width: 100%;
  max-width: 480px;
  height: calc(var(--sems-tabbar-height) + env(safe-area-inset-bottom));
  padding-bottom: env(safe-area-inset-bottom);
  transform: translateX(-50%);
  background-color: var(--sems-bg-card);
  border-top: 1px solid var(--sems-border);
}

.sems-tabbar__item {
  display: flex;
  flex: 1;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 2px;
  min-width: 0;
  min-height: 44px;
  padding: 6px 0 4px;
  font-size: var(--sems-text-xs);
  line-height: 1.25;
  color: var(--sems-text-secondary);
  text-decoration: none;
  transition: color var(--sems-dur-fast) var(--sems-ease-control);
}

.sems-tabbar__item:hover {
  color: var(--sems-text-primary);
}

.sems-tabbar__item.is-active {
  color: var(--sems-color-primary);
  font-weight: 600;
}

.sems-tabbar__item:focus-visible {
  outline: 2px solid var(--sems-color-primary);
  outline-offset: -2px;
  border-radius: var(--sems-radius-md);
}

/* 居中扫码按钮：56px 圆形主色，向上凸起 24px，白圈与标签栏分出层次 */
.sems-tabbar__item--scan {
  position: relative;
  padding-top: 0;
}

.sems-tabbar__scan-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 56px;
  height: 56px;
  margin-top: -24px;
  border-radius: 50%;
  background-color: var(--sems-color-primary);
  color: var(--sems-bg-card);
  box-shadow:
    0 0 0 4px var(--sems-bg-card),
    var(--sems-shadow-card);
  transition: background-color var(--sems-dur-fast) var(--sems-ease-control);
}

.sems-tabbar__item--scan:hover .sems-tabbar__scan-btn {
  background-color: var(--sems-color-primary-dark);
}

.sems-tabbar__item--scan.is-active .sems-tabbar__scan-btn {
  background-color: var(--sems-color-primary-dark);
}

.sems-tabbar__item--scan:focus-visible {
  outline: none;
}

.sems-tabbar__item--scan:focus-visible .sems-tabbar__scan-btn {
  outline: 2px solid var(--sems-color-primary);
  outline-offset: 3px;
}
</style>
