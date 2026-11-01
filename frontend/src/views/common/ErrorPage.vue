<script setup>
import { computed } from 'vue'
import { useRouter } from 'vue-router'
import ResultCard from '@/components/ResultCard.vue'
import { useUserStore } from '@/stores/user'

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
</script>

<template>
  <div class="sems-error-page">
    <ResultCard
      :type="copy.type"
      :title="copy.title"
      :description="copy.description"
      class="sems-error-page__card"
    >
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
</template>

<style scoped>
.sems-error-page {
  display: flex;
  box-sizing: border-box;
  align-items: center;
  justify-content: center;
  min-height: 100vh;
  padding: var(--sems-space-4);
  background-color: var(--sems-bg-page);
}

.sems-error-page__card {
  width: 100%;
  max-width: 480px;
  box-sizing: border-box;
}
</style>
