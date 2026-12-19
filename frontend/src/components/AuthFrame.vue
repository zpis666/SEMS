<script setup>
import { ref } from 'vue'
import { Box, Check } from '@element-plus/icons-vue'
import AuthLoop from '@/components/AuthLoop.vue'
import { useBreakpoint } from '@/utils/useBreakpoint'
import { useGsap } from '@/utils/useGsap'
import { gsap } from '@/utils/gsap'

// 公共页框架（PG-01~PG-03，视觉规范第 3、4 节）：
// 桌面（≥768px）左右分栏：左侧深青墨品牌区（一只袋子的循环示意 + 文案），右侧白卡表单；
// 手机只有表单卡，卡上方是品牌标记；brand=false（修改密码）只显示居中白卡。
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

const root = ref(null)
useGsap(root, ({ q }) => {
  // 整个公共页只做一次上移淡入；品牌区里的循环示意有自己的时刻（AuthLoop）
  const targets = q(
    '.sems-auth__brand-top, .sems-auth__brand-main, .sems-auth__features, .sems-auth__minibrand, .sems-auth__card',
  )
  if (!targets.length) return
  gsap.from(targets, {
    y: 14,
    autoAlpha: 0,
    duration: 0.7,
    stagger: 0.07,
    ease: 'sems-out',
    clearProps: 'transform,opacity,visibility',
  })
})
</script>

<template>
  <div
    ref="root"
    class="sems-auth"
    :class="{ 'is-split': brand && !isMobile, 'is-brandless': !brand }"
  >
    <section
      v-if="brand && !isMobile"
      class="sems-auth__brand"
    >
      <header class="sems-auth__brand-top">
        <div class="sems-auth__logo">
          <span class="sems-auth__mark">
            <el-icon :size="18">
              <Box />
            </el-icon>
          </span>
          <span class="sems-auth__logo-text">SEMS 共享快递袋</span>
        </div>
        <span class="sems-auth__eyebrow">共享快递包装循环系统</span>
      </header>

      <div class="sems-auth__brand-main">
        <h2 class="sems-auth__tagline">
          一只袋子，<br>循环每一次投递
        </h2>
        <AuthLoop class="sems-auth__scene" />
      </div>

      <ul class="sems-auth__features">
        <li
          v-for="feature in FEATURES"
          :key="feature"
        >
          <span class="sems-auth__feature-icon">
            <el-icon :size="12">
              <Check />
            </el-icon>
          </span>
          <span>{{ feature }}</span>
        </li>
      </ul>
    </section>

    <main class="sems-auth__panel">
      <div class="sems-auth__panel-inner">
        <div
          v-if="!brand || isMobile"
          class="sems-auth__minibrand"
        >
          <span class="sems-auth__mark sems-auth__mark--ink">
            <el-icon :size="18">
              <Box />
            </el-icon>
          </span>
          <span>SEMS 共享快递袋</span>
        </div>

        <div class="sems-card sems-auth__card">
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

.sems-auth.is-split {
  flex-direction: row;
}

/* ---- 品牌区（深青墨）：一只袋子的循环 ---- */
.sems-auth__brand {
  position: relative;
  display: flex;
  flex: 0 1 46%;
  flex-direction: column;
  justify-content: space-between;
  gap: var(--sems-space-5);
  box-sizing: border-box;
  min-height: 100vh;
  max-width: 680px;
  padding: var(--sems-space-6) var(--sems-space-6) var(--sems-space-5);
  overflow: hidden;
  background-color: var(--sems-ink);
  color: var(--sems-on-ink);
}

.sems-auth__brand::before {
  content: "";
  position: absolute;
  inset: 0;
  background:
    radial-gradient(circle at 16% 6%, color-mix(in srgb, var(--sems-color-primary-bright) 15%, transparent) 0, transparent 44%),
    radial-gradient(circle at 92% 98%, color-mix(in srgb, var(--sems-color-primary) 32%, transparent) 0, transparent 48%);
  pointer-events: none;
}

.sems-auth__brand > * {
  position: relative;
}

.sems-auth__brand-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--sems-space-3);
}

.sems-auth__logo {
  display: flex;
  align-items: center;
  gap: var(--sems-space-2);
}

.sems-auth__logo-text {
  font-size: var(--sems-text-md);
  font-weight: 600;
  letter-spacing: 0.01em;
}

.sems-auth__eyebrow {
  font-size: var(--sems-text-xs);
  letter-spacing: 0.12em;
  color: var(--sems-on-ink-muted);
}

.sems-auth__mark {
  display: inline-flex;
  flex-shrink: 0;
  align-items: center;
  justify-content: center;
  width: 34px;
  height: 34px;
  border-radius: var(--sems-radius-md);
  background-color: var(--sems-ink-raised);
  color: var(--sems-color-primary-bright);
  box-shadow: inset 0 0 0 1px var(--sems-on-ink-line);
}

.sems-auth__mark--ink {
  background-color: var(--sems-ink);
  box-shadow: none;
}

.sems-auth__brand-main {
  display: flex;
  flex: 1;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: var(--sems-space-4);
  min-height: 0;
  padding: var(--sems-space-3) 0;
}

.sems-auth__tagline {
  align-self: flex-start;
  margin: 0;
  font-size: var(--sems-text-5xl);
  font-weight: 600;
  line-height: 1.22;
  letter-spacing: -0.01em;
  color: var(--sems-on-ink);
}

.sems-auth__scene {
  width: 100%;
  max-width: 400px;
}

.sems-auth__features {
  display: flex;
  flex-direction: column;
  gap: var(--sems-space-2);
  margin: 0;
  padding: var(--sems-space-4) 0 0;
  border-top: 1px solid var(--sems-on-ink-line);
  list-style: none;
  font-size: var(--sems-text-sm);
  color: var(--sems-on-ink-muted);
}

.sems-auth__features li {
  display: flex;
  align-items: center;
  gap: var(--sems-space-2);
}

.sems-auth__feature-icon {
  display: inline-flex;
  flex-shrink: 0;
  align-items: center;
  justify-content: center;
  width: 18px;
  height: 18px;
  border-radius: var(--sems-radius-full);
  background-color: color-mix(in srgb, var(--sems-color-primary-bright) 16%, transparent);
  color: var(--sems-color-primary-bright);
}

/* ---- 表单区 ---- */
.sems-auth__panel {
  display: flex;
  flex: 1;
  min-width: 0;
  padding: var(--sems-space-5) var(--sems-space-4);
}

.sems-auth__panel-inner {
  width: 100%;
  max-width: 420px;
  margin: auto;
}

.sems-auth__minibrand {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: var(--sems-space-2);
  margin-bottom: var(--sems-space-5);
  font-size: var(--sems-text-md);
  font-weight: 600;
  color: var(--sems-text-primary);
}

.sems-auth__card {
  box-sizing: border-box;
  width: 100%;
  padding: var(--sems-space-6) var(--sems-space-5);
  border-radius: var(--sems-radius-lg);
}

.sems-auth.is-split .sems-auth__card,
.sems-auth.is-brandless .sems-auth__card {
  padding: var(--sems-space-6) var(--sems-space-6);
}

.sems-auth__head {
  margin-bottom: var(--sems-space-5);
}

.sems-auth__title {
  margin: 0;
  font-size: var(--sems-text-3xl);
  font-weight: 600;
  line-height: var(--sems-leading-snug);
  letter-spacing: -0.01em;
  color: var(--sems-text-primary);
}

.sems-auth__subtitle {
  margin: var(--sems-space-1) 0 0;
  font-size: var(--sems-text-sm);
  color: var(--sems-text-secondary);
}

.sems-auth__footer {
  margin-top: var(--sems-space-4);
  padding-top: var(--sems-space-4);
  border-top: 1px solid var(--sems-border);
  text-align: center;
  font-size: var(--sems-text-sm);
  color: var(--sems-text-secondary);
}

@media (max-width: 767px) {
  .sems-auth__panel {
    padding: var(--sems-space-6) var(--sems-space-4);
  }

  .sems-auth__card {
    padding: var(--sems-space-5) var(--sems-space-4);
  }
}

/* 矮屏桌面：压缩品牌区纵向占用，避免循环示意被裁切 */
@media (max-height: 800px) and (min-width: 768px) {
  .sems-auth__brand {
    gap: var(--sems-space-3);
    padding: var(--sems-space-5) var(--sems-space-5) var(--sems-space-4);
  }

  .sems-auth__brand-main {
    gap: var(--sems-space-2);
    padding: var(--sems-space-1) 0;
  }

  .sems-auth__tagline {
    font-size: var(--sems-text-4xl);
  }

  .sems-auth__scene {
    max-width: 300px;
  }

  .sems-auth__features {
    padding-top: var(--sems-space-3);
  }
}

@media (max-height: 640px) and (min-width: 768px) {
  .sems-auth__features {
    display: none;
  }
}
</style>
