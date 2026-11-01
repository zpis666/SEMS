<script setup>
// 站点卡（PG-05）：名称、地址、营业时间、可用库存；库存为 0 灰显并标"暂无可用"（PG-05 交互）
defineProps({
  station: {
    type: Object,
    required: true,
  },
})
</script>

<template>
  <article
    class="sems-card sems-station-card"
    :class="{ 'is-empty': station.available === 0 }"
  >
    <div class="sems-station-card__head">
      <h3 class="sems-station-card__name">
        {{ station.name }}
      </h3>
      <div class="sems-station-card__stock">
        <span class="sems-station-card__num sems-num">{{ station.available ?? 0 }}</span>
        <span class="sems-station-card__unit">可用</span>
      </div>
    </div>
    <p class="sems-station-card__line sems-muted">
      {{ station.address || '—' }}
    </p>
    <p class="sems-station-card__line sems-muted">
      营业时间 {{ station.openHours || '—' }}
    </p>
    <p
      v-if="station.available === 0"
      class="sems-station-card__empty"
    >
      暂无可用
    </p>
  </article>
</template>

<style scoped>
.sems-station-card {
  display: flex;
  flex-direction: column;
  gap: var(--sems-space-1);
  border-radius: var(--sems-radius-lg);
}

.sems-station-card__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--sems-space-3);
  min-width: 0;
}

.sems-station-card__name {
  margin: 0;
  min-width: 0;
  font-size: 16px;
  font-weight: 600;
  color: var(--sems-text-primary);
  overflow-wrap: anywhere;
}

.sems-station-card__stock {
  display: flex;
  flex-shrink: 0;
  align-items: baseline;
  gap: var(--sems-space-1);
}

.sems-station-card__num {
  font-size: 28px;
  font-weight: 600;
  line-height: 1.2;
  color: var(--sems-color-primary);
}

.sems-station-card__unit {
  font-size: 12px;
  color: var(--sems-text-secondary);
}

.sems-station-card__line {
  margin: 0;
  overflow-wrap: anywhere;
}

.sems-station-card__empty {
  margin: var(--sems-space-1) 0 0;
  font-size: 13px;
  font-weight: 600;
  color: var(--sems-text-placeholder);
}

/* 库存为 0：数字与名称灰显，不抢主色 */
.sems-station-card.is-empty .sems-station-card__num {
  color: var(--sems-text-placeholder);
}

.sems-station-card.is-empty .sems-station-card__name {
  color: var(--sems-text-regular);
}
</style>
