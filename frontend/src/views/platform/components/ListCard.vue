<script setup>
// 平台端列表内容卡（视觉规范第 3、10 节）：账簿式——卡片头（标题 + 数量）→ 表格贴边 → 分页条。
// 使用 .sems-card--flush 去掉内边距，让表头与行贴边；手机档卡片列表自带内边距。
defineProps({
  title: {
    type: String,
    default: '',
  },
  subtitle: {
    type: String,
    default: '',
  },
  flush: {
    type: Boolean,
    default: true,
  },
})
</script>

<template>
  <section
    class="sems-card sems-list-card"
    :class="{ 'sems-card--flush': flush }"
  >
    <header
      v-if="title || $slots.actions"
      class="sems-list-card__head"
    >
      <div class="sems-list-card__titles">
        <h2
          v-if="title"
          class="sems-card__title"
        >
          {{ title }}
        </h2>
        <p
          v-if="subtitle"
          class="sems-card__sub"
        >
          {{ subtitle }}
        </p>
      </div>
      <div
        v-if="$slots.actions"
        class="sems-list-card__actions"
      >
        <slot name="actions" />
      </div>
    </header>
    <div class="sems-list-card__body">
      <slot />
    </div>
    <footer
      v-if="$slots.footer"
      class="sems-list-card__foot"
    >
      <slot name="footer" />
    </footer>
  </section>
</template>

<style scoped>
.sems-list-card {
  display: flex;
  flex-direction: column;
  min-width: 0;
  overflow: hidden;
}

.sems-list-card__head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--sems-space-2) var(--sems-space-3);
  padding: var(--sems-space-3) var(--sems-space-4);
  border-bottom: 1px solid var(--sems-border);
  min-width: 0;
}

.sems-list-card__titles {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: var(--sems-space-1) var(--sems-space-3);
  min-width: 0;
}

.sems-list-card__titles .sems-card__title,
.sems-list-card__titles .sems-card__sub {
  margin: 0;
}

.sems-list-card__actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--sems-space-2);
}

.sems-list-card__body {
  flex: 1;
  min-width: 0;
}

/* 行键列（单号、袋码、名称）：加深加粗，账簿里一眼定位 */
.sems-list-card__body :deep(.sems-key) {
  font-weight: 600;
  color: var(--sems-text-primary);
}

/* 首屏骨架：贴边卡片内留出与卡片头一致的呼吸 */
.sems-list-card__body :deep(.sems-page-state > .el-skeleton) {
  padding: var(--sems-space-4);
}

.sems-list-card__foot {
  padding: var(--sems-space-3) var(--sems-space-4) var(--sems-space-4);
  border-top: 1px solid var(--sems-border);
  min-width: 0;
}

@media (max-width: 767px) {
  /* 手机档转卡片列表：卡片本身是白卡，外层列表卡给它留边距 */
  .sems-list-card__body :deep(.sems-responsive-table__cards),
  .sems-list-card__body :deep(.sems-audit-table__cards) {
    padding: var(--sems-space-3);
  }
}
</style>
