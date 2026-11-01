<script setup>
// 管理端页面标题行（视觉规范第 3 节）：标题 20px/600 + 副标题；右侧放唯一的主操作按钮
defineProps({
  title: {
    type: String,
    required: true,
  },
  subtitle: {
    type: String,
    default: '',
  },
})
</script>

<template>
  <div class="sems-page-header">
    <div class="sems-page-header__text">
      <h1 class="sems-page-header__title">
        {{ title }}
      </h1>
      <p
        v-if="subtitle"
        class="sems-page-header__subtitle"
      >
        {{ subtitle }}
      </p>
    </div>
    <div
      v-if="$slots.default"
      class="sems-page-header__actions"
    >
      <slot />
    </div>
  </div>
</template>

<style scoped>
.sems-page-header__text {
  min-width: 0;
}

.sems-page-header__actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--sems-space-2);
}
</style>
