<script setup>
import { computed, onMounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ArrowLeft, Camera, HomeFilled, Tickets, User } from '@element-plus/icons-vue'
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
      <router-view />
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
  max-width: 480px;
  min-height: 100vh;
  margin: 0 auto;
  font-size: 15px;
  background-color: var(--sems-bg-page);
  min-width: 0;
}

.sems-user-app__bar {
  position: sticky;
  top: 0;
  z-index: 10;
  display: flex;
  align-items: center;
  justify-content: center;
  height: 48px;
  padding: 0 var(--sems-space-4);
  background-color: var(--sems-bg-card);
  border-bottom: 1px solid var(--sems-border);
}

.sems-user-app__back {
  position: absolute;
  left: var(--sems-space-2);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 44px;
  height: 44px;
  padding: 0;
  border: 0;
  border-radius: var(--sems-radius-sm);
  background: none;
  color: var(--sems-text-primary);
  cursor: pointer;
}

.sems-user-app__title {
  margin: 0;
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 16px;
  font-weight: 600;
  color: var(--sems-text-primary);
}

/* 内容区左右 16px；底部留出标签栏与扫码按钮凸起的空间 */
.sems-user-app__content {
  box-sizing: border-box;
  min-width: 0;
  padding: var(--sems-space-3) var(--sems-space-4)
    calc(var(--sems-tabbar-height) + var(--sems-space-6) + env(safe-area-inset-bottom));
}

.sems-tabbar {
  position: fixed;
  bottom: 0;
  left: 50%;
  z-index: 20;
  display: flex;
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
  font-size: 12px;
  color: var(--sems-text-secondary);
  text-decoration: none;
}

.sems-tabbar__item.is-active {
  color: var(--sems-color-primary);
  font-weight: 600;
}

/* 居中扫码按钮：56px 圆形主色，向上凸起 */
.sems-tabbar__item--scan {
  position: relative;
}

.sems-tabbar__scan-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 56px;
  height: 56px;
  margin-top: -22px;
  border-radius: 50%;
  background-color: var(--sems-color-primary);
  color: var(--sems-bg-card);
  box-shadow: var(--sems-shadow-card);
}

.sems-tabbar__item--scan.is-active .sems-tabbar__scan-btn {
  background-color: var(--sems-color-primary-dark);
}
</style>
