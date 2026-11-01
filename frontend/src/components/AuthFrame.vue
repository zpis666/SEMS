<script setup>
import { Box, Check } from '@element-plus/icons-vue'
import { useBreakpoint } from '@/utils/useBreakpoint'

// 公共页框架（PG-01~PG-03，视觉规范第 3、5 节）：
// 桌面（≥768px）左右分栏：左侧主色品牌区，右侧白卡表单；手机只有表单卡，顶部 Logo。
// brand=false 时只显示居中白卡（修改密码页，已登录态下不需要品牌区）。
defineProps({
  title: {
    type: String,
    required: true,
  },
  subtitle: {
    type: String,
    default: '',
  },
  brand: {
    type: Boolean,
    default: true,
  },
})

const FEATURES = ['扫码取袋，用完归还，就近循环', '站点库存与袋况实时更新', '全程流转可追溯，操作留痕可审计']

const { isMobile } = useBreakpoint()
</script>

<template>
  <div
    class="sems-auth"
    :class="{ 'is-split': brand && !isMobile }"
  >
    <section
      v-if="brand && !isMobile"
      class="sems-auth__brand"
    >
      <div class="sems-auth__logo">
        <el-icon :size="28">
          <Box />
        </el-icon>
        <span>SEMS 共享快递袋</span>
      </div>
      <p class="sems-auth__tagline">
        一只袋子，循环每一次投递
      </p>
      <ul class="sems-auth__features">
        <li
          v-for="feature in FEATURES"
          :key="feature"
        >
          <el-icon><Check /></el-icon>
          <span>{{ feature }}</span>
        </li>
      </ul>
    </section>

    <main class="sems-auth__panel">
      <div class="sems-card sems-auth__card">
        <div
          v-if="brand && isMobile"
          class="sems-auth__mobile-logo"
        >
          <el-icon :size="24">
            <Box />
          </el-icon>
          <span>SEMS 共享快递袋</span>
        </div>
        <header class="sems-auth__head">
          <h1 class="sems-auth__title">
            {{ title }}
          </h1>
          <p
            v-if="subtitle"
            class="sems-auth__subtitle"
          >
            {{ subtitle }}
          </p>
        </header>
        <slot />
        <footer
          v-if="$slots.footer"
          class="sems-auth__footer"
        >
          <slot name="footer" />
        </footer>
      </div>
    </main>
  </div>
</template>

<style scoped>
.sems-auth {
  display: flex;
  flex-direction: column;
  min-height: 100vh;
  background-color: var(--sems-bg-page);
}

.sems-auth__brand {
  display: flex;
  flex: 0 0 42%;
  flex-direction: column;
  justify-content: center;
  gap: var(--sems-space-4);
  padding: var(--sems-space-6);
  background-color: var(--sems-color-primary);
  color: var(--sems-bg-card);
}

.sems-auth__logo {
  display: flex;
  align-items: center;
  gap: var(--sems-space-2);
  font-size: 20px;
  font-weight: 600;
}

.sems-auth__tagline {
  margin: 0;
  font-size: 22px;
  font-weight: 600;
}

.sems-auth__features {
  display: flex;
  flex-direction: column;
  gap: var(--sems-space-2);
  margin: 0;
  padding: 0;
  list-style: none;
  font-size: 13px;
  color: var(--sems-color-primary-soft);
}

.sems-auth__features li {
  display: flex;
  align-items: center;
  gap: var(--sems-space-2);
}

.sems-auth.is-split {
  flex-direction: row;
}

.sems-auth__panel {
  display: flex;
  flex: 1;
  align-items: center;
  justify-content: center;
  box-sizing: border-box;
  min-width: 0;
  padding: var(--sems-space-5) var(--sems-space-4);
}

.sems-auth__card {
  box-sizing: border-box;
  width: 100%;
  max-width: 400px;
  padding: var(--sems-space-6) var(--sems-space-5);
  border-radius: var(--sems-radius-lg);
}

.sems-auth__mobile-logo {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: var(--sems-space-2);
  margin-bottom: var(--sems-space-4);
  font-size: 18px;
  font-weight: 600;
  color: var(--sems-color-primary);
}

.sems-auth__head {
  margin-bottom: var(--sems-space-5);
}

.sems-auth__title {
  margin: 0;
  font-size: 20px;
  font-weight: 600;
  color: var(--sems-text-primary);
}

.sems-auth__subtitle {
  margin: var(--sems-space-1) 0 0;
  font-size: 13px;
  color: var(--sems-text-secondary);
}

.sems-auth__footer {
  margin-top: var(--sems-space-4);
  text-align: center;
  font-size: 13px;
  color: var(--sems-text-secondary);
}
</style>
