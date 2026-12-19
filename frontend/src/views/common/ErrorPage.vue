<script setup>
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import { Box } from '@element-plus/icons-vue'
import ResultCard from '@/components/ResultCard.vue'
import { useUserStore } from '@/stores/user'
import { useGsap } from '@/utils/useGsap'
import { gsap } from '@/utils/gsap'

// PG-04 无权限 / 页面不存在（FR-M1-12）：/403 与 /:pathMatch(.*)* 共用本组件，文案由 code 决定
const props = defineProps({
  code: {
    type: Number,
    default: 404,
  },
})

const router = useRouter()
const user = useUserStore()

const COPY = {
  403: { title: '没有访问权限', description: '当前账号无权访问该页面。如需开通权限，请联系管理员。', type: 'warning' },
  404: { title: '页面不存在', description: '您访问的地址不存在，或页面已被移动。', type: 'info' },
}

const copy = computed(() => (props.code === 403 ? COPY[403] : COPY[404]))

// 已登录按角色回首页；未登录（或资料未加载）去路由 "/"，由其重定向到登录页
function goHome() {
  router.replace(user.profile ? user.homePath : '/')
}

const root = ref(null)
useGsap(root, ({ q }) => {
  const brand = q('.sems-error-page__brand')
  if (brand.length) {
    gsap.from(brand, { y: 14, autoAlpha: 0, duration: 0.7, ease: 'sems-out', clearProps: 'transform,opacity,visibility' })
  }
})
</script>

<template>
  <div
    ref="root"
    class="sems-error-page"
  >
    <div class="sems-error-page__inner">
      <div class="sems-error-page__brand">
        <span class="sems-error-page__mark">
          <el-icon :size="18">
            <Box />
          </el-icon>
        </span>
        <span>SEMS 共享快递袋</span>
      </div>

      <ResultCard
        :type="copy.type"
        :title="copy.title"
        :description="copy.description"
        class="sems-card sems-error-page__card"
      >
        <p class="sems-error-page__code">
          <span class="sems-code-chip sems-num">HTTP {{ code }}</span>
        </p>
        <template #actions>
          <el-button
            type="primary"
            @click="goHome"
          >
            返回首页
          </el-button>
        </template>
      </ResultCard>
    </div>
  </div>
</template>

<style scoped>
.sems-error-page {
  position: relative;
  display: flex;
  box-sizing: border-box;
  align-items: center;
  justify-content: center;
  min-height: 100vh;
  padding: var(--sems-space-5) var(--sems-space-4);
  overflow: hidden;
  background-color: var(--sems-bg-page);
}

.sems-error-page::before {
  content: "";
  position: absolute;
  inset: 0;
  background: radial-gradient(
    circle at 50% 0,
    color-mix(in srgb, var(--sems-color-primary) 7%, transparent) 0,
    transparent 46%
  );
  pointer-events: none;
}

.sems-error-page__inner {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--sems-space-5);
  width: 100%;
  max-width: 480px;
}

.sems-error-page__brand {
  display: inline-flex;
  align-items: center;
  gap: var(--sems-space-2);
  font-size: var(--sems-text-md);
  font-weight: 600;
  color: var(--sems-text-primary);
}

.sems-error-page__mark {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 34px;
  height: 34px;
  border-radius: var(--sems-radius-md);
  background-color: var(--sems-ink);
  color: var(--sems-color-primary-bright);
}

.sems-error-page__card {
  box-sizing: border-box;
  width: 100%;
}

.sems-error-page__code {
  margin: 0;
  text-align: center;
}
</style>
