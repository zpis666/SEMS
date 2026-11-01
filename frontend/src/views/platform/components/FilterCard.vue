<script setup>
import { ref, watch } from 'vue'
import { useBreakpoint } from '@/utils/useBreakpoint'

// 筛选卡（视觉规范第 3 节）：桌面横排；手机档纵向堆叠，并可收起，省出列表空间。
// 默认插槽放 el-form-item；#actions 放查询与重置按钮。
const { isMobile } = useBreakpoint()
const expanded = ref(true)

watch(isMobile, (value) => {
  expanded.value = !value
}, { immediate: true })
</script>

<template>
  <section class="sems-card sems-filter">
    <div
      v-if="isMobile"
      class="sems-filter__toggle"
    >
      <el-button
        link
        type="primary"
        @click="expanded = !expanded"
      >
        {{ expanded ? '收起筛选' : '展开筛选' }}
      </el-button>
    </div>
    <el-form
      v-show="!isMobile || expanded"
      inline
      class="sems-filter__form"
      @submit.prevent
    >
      <slot />
      <el-form-item
        v-if="$slots.actions"
        class="sems-filter__actions"
      >
        <slot name="actions" />
      </el-form-item>
    </el-form>
  </section>
</template>

<style scoped>
.sems-filter {
  padding: var(--sems-space-3) var(--sems-space-4);
}

.sems-filter__toggle {
  display: flex;
  justify-content: flex-end;
  margin-bottom: var(--sems-space-2);
}

.sems-filter__form {
  display: flex;
  flex-wrap: wrap;
  gap: 0 var(--sems-space-2);
}

.sems-filter__form :deep(.el-form-item) {
  margin-bottom: var(--sems-space-2);
  margin-right: 0;
}

.sems-filter__form :deep(.el-input),
.sems-filter__form :deep(.el-select),
.sems-filter__form :deep(.el-date-editor) {
  width: 180px;
}

.sems-filter__form :deep(.el-date-editor--datetimerange.el-input__wrapper) {
  width: 360px;
}

@media (max-width: 767px) {
  .sems-filter__form {
    flex-direction: column;
    align-items: stretch;
  }

  .sems-filter__form :deep(.el-form-item) {
    display: flex;
    width: 100%;
  }

  .sems-filter__form :deep(.el-form-item__content) {
    flex: 1;
    min-width: 0;
  }

  .sems-filter__form :deep(.el-input),
  .sems-filter__form :deep(.el-select),
  .sems-filter__form :deep(.el-date-editor),
  .sems-filter__form :deep(.el-date-editor--datetimerange.el-input__wrapper) {
    width: 100%;
  }
}
</style>
