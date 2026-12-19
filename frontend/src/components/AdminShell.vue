<script setup>
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ArrowDown, Expand, Fold, Menu } from '@element-plus/icons-vue'
import { ElMessageBox } from 'element-plus'
import AdminSideMenu from '@/components/AdminSideMenu.vue'
import { useBreakpoint } from '@/utils/useBreakpoint'
import { ROLE, enumLabel } from '@/constants/enums'
import { useUserStore } from '@/stores/user'
import { useWsStore } from '@/stores/ws'

// 管理端外壳（视觉规范第 3 节）：侧栏（菜单来自路由）+ 顶栏 + 内容区。
// 桌面展开 232px；平板默认折叠为 64px 图标栏；手机隐藏侧栏，顶栏汉堡按钮打开抽屉。
defineProps({
  menus: {
    type: Array,
    default: () => [],
  },
  subtitle: {
    type: String,
    default: '',
  },
  // 站点端显示本站名称；平台端留空
  stationName: {
    type: String,
    default: '',
  },
})

const route = useRoute()
const router = useRouter()
const user = useUserStore()
const ws = useWsStore()
const { isMobile, isTablet } = useBreakpoint()

const collapsed = ref(false)
const drawerOpen = ref(false)

// 平板进入即折叠；切换断点时重新按档位决定，手动切换在同一档位内保留
watch(
  isTablet,
  (value) => {
    collapsed.value = value
  },
  { immediate: true },
)

const pageTitle = computed(() => route.meta?.title ?? '')
const nickname = computed(() => user.profile?.nickname ?? '')
const roleLabel = computed(() => enumLabel(ROLE, user.profile?.role))

// WebSocket 状态点（SDS 7.3.5）：open 绿 / connecting 黄 / closed 红 / idle 灰，颜色之外给出文字提示
const WS_TEXT = {
  open: '实时连接正常',
  connecting: '正在连接实时通道',
  closed: '实时连接已断开，正在重连',
  idle: '未连接',
}
const wsKey = computed(() => (Object.hasOwn(WS_TEXT, ws.status) ? ws.status : 'idle'))
const wsText = computed(() => WS_TEXT[wsKey.value])

function onToggle() {
  if (isMobile.value) drawerOpen.value = true
  else collapsed.value = !collapsed.value
}

async function logout() {
  try {
    await ElMessageBox.confirm('确定要退出登录吗？', '退出登录', {
      type: 'warning',
      confirmButtonText: '退出',
      cancelButtonText: '取消',
    })
  } catch {
    return // 取消
  }
  await user.logout()
  router.push({ path: '/login' })
}

function onCommand(command) {
  if (command === 'password') router.push({ path: '/change-password' })
  else if (command === 'logout') logout()
}
</script>

<template>
  <div class="sems-admin">
    <aside
      v-if="!isMobile"
      class="sems-admin__aside"
      :class="{ 'is-collapsed': collapsed }"
    >
      <AdminSideMenu
        :menus="menus"
        :subtitle="subtitle"
        :collapsed="collapsed"
      />
    </aside>
    <el-drawer
      v-else
      v-model="drawerOpen"
      direction="ltr"
      size="248px"
      :with-header="false"
      class="sems-admin__drawer"
    >
      <AdminSideMenu
        :menus="menus"
        :subtitle="subtitle"
        :collapsed="false"
        @navigate="drawerOpen = false"
      />
    </el-drawer>

    <div class="sems-admin__main">
      <header class="sems-admin__header">
        <el-button
          text
          class="sems-admin__toggle"
          :aria-label="isMobile ? '打开菜单' : collapsed ? '展开侧栏' : '收起侧栏'"
          @click="onToggle"
        >
          <el-icon :size="18">
            <Menu v-if="isMobile" />
            <Expand v-else-if="collapsed" />
            <Fold v-else />
          </el-icon>
        </el-button>
        <h1 class="sems-admin__title">
          {{ pageTitle }}
        </h1>
        <div class="sems-admin__right">
          <span
            v-if="stationName"
            class="sems-admin__station"
            :title="stationName"
          >{{ stationName }}</span>
          <el-tooltip
            :content="wsText"
            placement="bottom"
          >
            <span
              class="sems-live"
              :class="`is-${wsKey}`"
              role="status"
              :aria-label="wsText"
            >
              <span class="sems-live__dot" />
              <span class="sems-live__text">{{ wsText }}</span>
            </span>
          </el-tooltip>
          <el-dropdown
            trigger="click"
            @command="onCommand"
          >
            <button
              type="button"
              class="sems-admin__user"
            >
              <span class="sems-admin__avatar">{{ (nickname || '?').slice(0, 1) }}</span>
              <span class="sems-admin__nick">{{ nickname }}</span>
              <el-icon><ArrowDown /></el-icon>
            </button>
            <template #dropdown>
              <el-dropdown-menu>
                <el-dropdown-item disabled>
                  {{ roleLabel }}
                </el-dropdown-item>
                <el-dropdown-item command="password">
                  修改密码
                </el-dropdown-item>
                <el-dropdown-item
                  command="logout"
                  divided
                >
                  退出登录
                </el-dropdown-item>
              </el-dropdown-menu>
            </template>
          </el-dropdown>
        </div>
      </header>
      <main class="sems-admin__content">
        <slot />
      </main>
    </div>
  </div>
</template>

<style scoped>
/* 侧栏与内容区两层地面：浅青侧栏 + 纸面内容，卡片是第三层白色 */
.sems-admin {
  display: flex;
  min-height: 100vh;
  background-color: var(--sems-bg-page);
}

.sems-admin__aside {
  position: sticky;
  top: 0;
  flex-shrink: 0;
  width: var(--sems-aside-width);
  height: 100vh;
  background-color: var(--sems-bg-tint);
  border-right: 1px solid var(--sems-border);
  transition: width 0.3s var(--sems-ease-soft);
  overflow: hidden;
}

.sems-admin__aside.is-collapsed {
  width: var(--sems-aside-width-collapsed);
}

.sems-admin__main {
  display: flex;
  flex: 1;
  flex-direction: column;
  min-width: 0;
}

.sems-admin__header {
  position: sticky;
  top: 0;
  z-index: 10;
  display: flex;
  align-items: center;
  gap: var(--sems-space-2);
  height: var(--sems-header-height);
  padding: 0 var(--sems-space-5) 0 var(--sems-space-3);
  background-color: color-mix(in srgb, var(--sems-bg-page) 86%, transparent);
  backdrop-filter: blur(10px);
  border-bottom: 1px solid var(--sems-border);
  min-width: 0;
}

.sems-admin__toggle {
  flex-shrink: 0;
  width: 32px;
  height: 32px;
  color: var(--sems-text-secondary);
}

.sems-admin__title {
  flex: 1;
  min-width: 0;
  margin: 0;
  font-size: var(--sems-text-md);
  font-weight: 600;
  color: var(--sems-text-regular);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.sems-admin__right {
  display: flex;
  align-items: center;
  flex-shrink: 0;
  gap: var(--sems-space-4);
  min-width: 0;
}

.sems-admin__station {
  max-width: 180px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: var(--sems-text-sm);
  color: var(--sems-text-regular);
}

.sems-admin__user {
  display: inline-flex;
  align-items: center;
  gap: var(--sems-space-2);
  max-width: 200px;
  padding: var(--sems-space-1) var(--sems-space-2) var(--sems-space-1) var(--sems-space-1);
  border: 0;
  border-radius: var(--sems-radius-full);
  background: none;
  color: var(--sems-text-primary);
  font: inherit;
  cursor: pointer;
  transition: background-color var(--sems-dur-fast) var(--sems-ease-control);
}

.sems-admin__user:hover {
  background-color: var(--sems-bg-card);
}

.sems-admin__avatar {
  display: inline-flex;
  flex-shrink: 0;
  align-items: center;
  justify-content: center;
  width: 26px;
  height: 26px;
  border-radius: 50%;
  background-color: var(--sems-ink);
  color: var(--sems-on-ink);
  font-size: var(--sems-text-sm);
  font-weight: 600;
}

.sems-admin__nick {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: var(--sems-text-sm);
}

.sems-admin__content {
  flex: 1;
  min-width: 0;
  padding: var(--sems-space-5) var(--sems-space-6) var(--sems-space-6);
}

/* 抽屉里的侧栏与桌面侧栏同一套外观 */
.sems-admin__drawer :deep(.el-drawer__body) {
  padding: 0;
  background-color: var(--sems-bg-tint);
}

@media (max-width: 1200px) {
  .sems-admin__content {
    padding: var(--sems-space-5);
  }
}

@media (max-width: 767px) {
  .sems-admin__header {
    padding: 0 var(--sems-space-3);
  }

  .sems-admin__station,
  .sems-live__text,
  .sems-admin__nick {
    display: none;
  }

  .sems-admin__right {
    gap: var(--sems-space-2);
  }

  .sems-admin__content {
    padding: var(--sems-space-4);
  }
}
</style>
