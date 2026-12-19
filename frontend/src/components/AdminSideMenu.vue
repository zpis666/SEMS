<script setup>
import { nextTick, onMounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import {
  Box,
  Goods,
  List,
  DataBoard,
  DataAnalysis,
  Document,
  DocumentChecked,
  MagicStick,
  Menu,
  OfficeBuilding,
  RefreshRight,
  Switch,
  Tickets,
  Tools,
  User,
} from '@element-plus/icons-vue'
import { gsap } from '@/utils/gsap'
import { useGsap } from '@/utils/useGsap'

// 管理端侧栏菜单（视觉规范第 3 节）。路由 meta.icon 的名称映射到组件；未知名称回落到 Menu。
// 选中态是一块跟着当前菜单项移动的白色底板（只动 transform），折叠时宽度即时对齐、位置照常补间。
const ICONS = {
  Box,
  Goods,
  List,
  DataBoard,
  DataAnalysis,
  Document,
  DocumentChecked,
  MagicStick,
  OfficeBuilding,
  RefreshRight,
  Switch,
  Tickets,
  Tools,
  User,
}

const props = defineProps({
  menus: {
    type: Array,
    default: () => [],
  },
  subtitle: {
    type: String,
    default: '',
  },
  collapsed: {
    type: Boolean,
    default: false,
  },
})

const emit = defineEmits(['navigate'])

const route = useRoute()
const wrap = ref(null)
const pill = ref(null)

function iconOf(name) {
  return ICONS[name] ?? Menu
}

// 当前菜单项：按 menus 的下标取 DOM，不依赖 Element Plus 何时给菜单项加上 is-active
// （父组件的路由监听先于子组件执行，读 class 会拿到上一个选中项）
function activeItem() {
  const index = props.menus.findIndex((menu) => menu.path === route.path)
  const items = wrap.value?.querySelectorAll('.el-menu-item')
  return index >= 0 && items?.[index] ? items[index] : null
}

// animate=false：直接就位（首次挂载）；否则补间过去。duration 由调用方给：切页 0.4s，折叠与侧栏宽度过渡同步
function syncPill(animate = true, duration = 0.4) {
  const item = activeItem()
  if (!pill.value) return
  if (!item) {
    gsap.set(pill.value, { autoAlpha: 0 })
    return
  }
  const vars = { x: item.offsetLeft, y: item.offsetTop, width: item.offsetWidth, height: item.offsetHeight, autoAlpha: 1 }
  if (animate) gsap.to(pill.value, { ...vars, duration, ease: 'sems-soft' })
  else gsap.set(pill.value, vars)
}

// 选中底板的位置是状态而不是动画：动效关闭（减弱动态效果、单元测试）时也要就位，所以用 runOr 给出直接就位的写法
const { runOr } = useGsap(wrap)

onMounted(() => {
  // 首帧直接就位，不播放
  syncPill(false)
})

watch(
  () => route.path,
  () => runOr(() => syncPill(true), () => syncPill(false)),
)

watch(
  () => props.collapsed,
  async () => {
    await nextTick()
    // 菜单项的尺寸在 collapse 生效的同一拍就变了（外层侧栏宽度仍在过渡），补间时长与侧栏一致
    runOr(() => syncPill(true, 0.3), () => syncPill(false))
  },
)
</script>

<template>
  <div class="sems-side-menu">
    <div class="sems-side-menu__brand">
      <span class="sems-side-menu__logo">
        <el-icon :size="18">
          <Box />
        </el-icon>
      </span>
      <div
        v-if="!collapsed"
        class="sems-side-menu__brand-text"
      >
        <div class="sems-side-menu__name">
          SEMS 共享快递袋
        </div>
        <div class="sems-side-menu__sub">
          {{ subtitle }}
        </div>
      </div>
    </div>

    <div
      ref="wrap"
      class="sems-side-menu__menu-wrap"
    >
      <span
        ref="pill"
        class="sems-side-menu__pill"
        aria-hidden="true"
      />
      <el-menu
        class="sems-side-menu__menu"
        :default-active="route.path"
        :collapse="collapsed"
        :collapse-transition="false"
        router
        @select="emit('navigate')"
      >
        <el-menu-item
          v-for="menu in menus"
          :key="menu.path"
          :index="menu.path"
        >
          <el-icon>
            <component :is="iconOf(menu.icon)" />
          </el-icon>
          <template #title>
            {{ menu.title }}
          </template>
        </el-menu-item>
      </el-menu>
    </div>
  </div>
</template>

<style scoped>
.sems-side-menu {
  display: flex;
  flex-direction: column;
  height: 100%;
  min-width: 0;
}

.sems-side-menu__brand {
  display: flex;
  align-items: center;
  gap: var(--sems-space-3);
  flex-shrink: 0;
  height: var(--sems-header-height);
  padding: 0 var(--sems-space-4);
  border-bottom: 1px solid var(--sems-border);
}

/* 品牌标记：深墨底 + 亮青图标，与登录页品牌区、用户端在持卡同一套材质 */
.sems-side-menu__logo {
  display: inline-flex;
  flex-shrink: 0;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  border-radius: var(--sems-radius-md);
  background-color: var(--sems-ink);
  color: var(--sems-color-primary-bright);
}

.sems-side-menu__brand-text {
  min-width: 0;
}

.sems-side-menu__name {
  font-size: var(--sems-text-md);
  font-weight: 600;
  line-height: var(--sems-leading-snug);
  color: var(--sems-text-primary);
  white-space: nowrap;
}

.sems-side-menu__sub {
  font-size: var(--sems-text-xs);
  color: var(--sems-text-secondary);
}

.sems-side-menu__menu-wrap {
  position: relative;
  flex: 1;
  min-height: 0;
  padding: var(--sems-space-3) 0;
  overflow-y: auto;
  overflow-x: hidden;
  scrollbar-width: thin;
}

/* 选中底板：绝对定位，只由 GSAP 改 x / y；圆角与左侧色条跟着底板走，不被缩放 */
.sems-side-menu__pill {
  position: absolute;
  top: 0;
  left: 0;
  width: 0;
  height: 0;
  border-radius: var(--sems-radius-md);
  background-color: var(--sems-bg-card);
  box-shadow: var(--sems-shadow-card), inset 3px 0 0 var(--sems-color-primary);
  opacity: 0;
  pointer-events: none;
}

/* 不设定位：让菜单项的 offsetLeft / offsetTop 以 .sems-side-menu__menu-wrap 为基准，与底板同一坐标系 */
.sems-side-menu__menu {
  position: static;
  border-right: none;
  background-color: transparent;
}

.sems-side-menu__menu :deep(.el-menu-item) {
  position: relative;
  z-index: 1;
  height: 40px;
  line-height: 40px;
  margin: 2px var(--sems-space-2);
  padding: 0 var(--sems-space-3) !important;
  border-radius: var(--sems-radius-md);
  color: var(--sems-text-regular);
  transition: color var(--sems-dur-fast) var(--sems-ease-control);
}

.sems-side-menu__menu :deep(.el-menu-item:hover) {
  color: var(--sems-text-primary);
}

.sems-side-menu__menu :deep(.el-menu-item.is-active) {
  background-color: transparent;
  color: var(--sems-color-primary);
  font-weight: 600;
}

/* 折叠态：图标栏，菜单项居中 */
.sems-side-menu__menu.el-menu--collapse :deep(.el-menu-item) {
  padding: 0 calc(50% - 10px) !important;
}

.sems-side-menu__menu :deep(.el-menu-item .el-icon) {
  width: 20px;
  margin-right: var(--sems-space-3);
  font-size: 18px;
}

.sems-side-menu__menu.el-menu--collapse :deep(.el-menu-item .el-icon) {
  margin-right: 0;
}
</style>
