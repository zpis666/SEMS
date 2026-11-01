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
    <p class="sems-bag-card__label">
      袋码
    </p>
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
      <div class="sems-bag-card__row">
        <dt>当前状态</dt>
        <dd>
          <BagStatusTag :status="bag.status" />
        </dd>
      </div>
    </dl>
  </section>
</template>

<style scoped>
.sems-bag-card {
  display: flex;
  flex-direction: column;
  gap: var(--sems-space-2);
  border-radius: var(--sems-radius-lg);
}

.sems-bag-card__label {
  margin: 0;
  font-size: 13px;
  color: var(--sems-text-secondary);
}

/* 袋码是最醒目的编码，略放大；长码省略号由 CodeText 处理 */
.sems-bag-card__code {
  font-size: 18px;
  font-weight: 600;
}

.sems-bag-card__code :deep(.sems-code) {
  font-size: 18px;
}

.sems-bag-card__rows {
  display: flex;
  flex-direction: column;
  gap: var(--sems-space-2);
  margin: var(--sems-space-2) 0 0;
  padding-top: var(--sems-space-2);
  border-top: 1px solid var(--sems-border);
}

.sems-bag-card__row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--sems-space-3);
  min-width: 0;
  font-size: 14px;
}

.sems-bag-card__row dt {
  flex-shrink: 0;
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
