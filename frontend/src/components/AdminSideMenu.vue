<script setup>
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

// 管理端侧栏菜单（视觉规范第 3 节）。路由 meta.icon 的名称映射到组件；未知名称回落到 Menu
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

defineProps({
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

function iconOf(name) {
  return ICONS[name] ?? Menu
}
</script>

<template>
  <div class="sems-side-menu">
    <div class="sems-side-menu__brand">
      <el-icon
        :size="24"
        class="sems-side-menu__logo"
      >
        <Box />
      </el-icon>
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

    <el-menu
      class="sems-side-menu__menu"
      :default-active="route.path"
      :collapse="collapsed"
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

.sems-side-menu__logo {
  flex-shrink: 0;
  color: var(--sems-color-primary);
}

.sems-side-menu__brand-text {
  min-width: 0;
}

.sems-side-menu__name {
  font-size: 15px;
  font-weight: 600;
  color: var(--sems-text-primary);
  white-space: nowrap;
}

.sems-side-menu__sub {
  font-size: 12px;
  color: var(--sems-text-secondary);
}

.sems-side-menu__menu {
  flex: 1;
  border-right: none;
  background-color: transparent;
  padding: var(--sems-space-2) 0;
}

.sems-side-menu__menu :deep(.el-menu-item) {
  height: 40px;
  line-height: 40px;
  margin: 2px var(--sems-space-2);
  border-radius: var(--sems-radius-sm);
  color: var(--sems-text-regular);
}

/* 选中态：主色浅底 + 主色文字 + 左侧 3px 主色条（视觉规范第 3 节） */
.sems-side-menu__menu :deep(.el-menu-item.is-active) {
  background-color: var(--sems-color-primary-soft);
  box-shadow: inset 3px 0 0 var(--sems-color-primary);
  color: var(--sems-color-primary);
  font-weight: 600;
}
</style>
