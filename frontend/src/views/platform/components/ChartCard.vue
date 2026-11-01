<script setup>
import PageState from '@/components/PageState.vue'

// 看板图表卡（PG-18）：标题 + 右上角操作（周期切换）+ 三态；图表本体由默认插槽提供（ChartPanel）
defineProps({
  title: {
    type: String,
    required: true,
  },
  loading: {
    type: Boolean,
    default: false,
  },
  error: {
    type: String,
    default: '',
  },
  empty: {
    type: Boolean,
    default: false,
  },
  emptyText: {
    type: String,
    default: '暂无数据',
  },
})

defineEmits(['retry'])
</script>

<template>
  <section class="sems-card sems-chart-card">
    <header class="sems-chart-card__head">
      <h2 class="sems-chart-card__title">
        {{ title }}
      </h2>
      <div
        v-if="$slots.actions"
        class="sems-chart-card__actions"
      >
        <slot name="actions" />
      </div>
    </header>
    <div class="sems-chart-card__body">
      <PageState
        :loading="loading"
        :error="error"
        :empty="empty"
        :empty-text="emptyText"
        @retry="$emit('retry')"
      >
        <slot />
      </PageState>
    </div>
  </section>
</template>

<style scoped>
.sems-chart-card {
  display: flex;
  flex-direction: column;
  gap: var(--sems-space-3);
}

.sems-chart-card__head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--sems-space-2);
}

.sems-chart-card__title {
  margin: 0;
  font-size: 16px;
  font-weight: 600;
  color: var(--sems-text-primary);
}

.sems-chart-card__body {
  min-width: 0;
  min-height: 260px;
}
</style>
