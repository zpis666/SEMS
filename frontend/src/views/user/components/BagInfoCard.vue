<script setup>
import BagStatusTag from '@/components/BagStatusTag.vue'
import CodeText from '@/components/CodeText.vue'

// 袋信息卡（PG-06 确认阶段）：字段照 BagDetailVO；用户扫码只有最小字段（SDS 5.2.2）
defineProps({
  bag: {
    type: Object,
    required: true,
  },
})
</script>

<template>
  <section class="sems-card sems-bag-card">
    <div class="sems-bag-card__head">
      <span class="sems-bag-card__label">袋码</span>
      <BagStatusTag :status="bag.status" />
    </div>

    <CodeText
      :value="bag.bagCode"
      class="sems-bag-card__code"
    />

    <dl class="sems-bag-card__rows">
      <div class="sems-bag-card__row">
        <dt>规格</dt>
        <dd>{{ bag.spec || '—' }}</dd>
      </div>
      <div class="sems-bag-card__row">
        <dt>所属站点</dt>
        <dd>{{ bag.stationName || '—' }}</dd>
      </div>
    </dl>
  </section>
</template>

<style scoped>
.sems-bag-card {
  display: flex;
  flex-direction: column;
  gap: var(--sems-space-2);
  padding: var(--sems-space-4);
  border-radius: var(--sems-radius-lg);
  min-width: 0;
}

.sems-bag-card__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--sems-space-2);
}

.sems-bag-card__label {
  font-size: var(--sems-text-sm);
  color: var(--sems-text-secondary);
}

/* 袋码是确认阶段最醒目的编码；长码省略号由 CodeText 处理 */
.sems-bag-card__code {
  font-size: var(--sems-text-xl);
  font-weight: 600;
  color: var(--sems-text-primary);
}

.sems-bag-card__code :deep(.sems-code) {
  font-size: var(--sems-text-xl);
  font-weight: 600;
  letter-spacing: 0.02em;
}

.sems-bag-card__rows {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin: var(--sems-space-1) 0 0;
  padding-top: var(--sems-space-3);
  border-top: 1px solid var(--sems-border);
}

.sems-bag-card__row {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: var(--sems-space-3);
  min-width: 0;
  font-size: var(--sems-text-base);
}

.sems-bag-card__row dt {
  flex-shrink: 0;
  font-size: var(--sems-text-sm);
  color: var(--sems-text-secondary);
}

.sems-bag-card__row dd {
  margin: 0;
  min-width: 0;
  text-align: right;
  overflow-wrap: anywhere;
  color: var(--sems-text-primary);
}
</style>
