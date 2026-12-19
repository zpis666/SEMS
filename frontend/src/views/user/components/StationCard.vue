<script setup>
import { Clock, Location } from '@element-plus/icons-vue'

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

    <div class="sems-station-card__lines">
      <p class="sems-station-card__line">
        <el-icon :size="13">
          <Location />
        </el-icon>
        <span>{{ station.address || '—' }}</span>
      </p>
      <p class="sems-station-card__line">
        <el-icon :size="13">
          <Clock />
        </el-icon>
        <span>营业时间 {{ station.openHours || '—' }}</span>
      </p>
    </div>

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
  gap: var(--sems-space-2);
  padding: var(--sems-space-4);
  border-radius: var(--sems-radius-lg);
  min-width: 0;
}

.sems-station-card__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--sems-space-3);
  min-width: 0;
}

.sems-station-card__name {
  margin: 0;
  min-width: 0;
  font-size: var(--sems-text-lg);
  font-weight: 600;
  line-height: var(--sems-leading-snug);
  color: var(--sems-text-primary);
  overflow-wrap: anywhere;
}

.sems-station-card__stock {
  display: flex;
  flex-shrink: 0;
  align-items: baseline;
  gap: 4px;
}

.sems-station-card__num {
  font-size: var(--sems-text-3xl);
  font-weight: 600;
  line-height: var(--sems-leading-tight);
  letter-spacing: -0.01em;
  color: var(--sems-color-primary);
}

.sems-station-card__unit {
  font-size: var(--sems-text-xs);
  color: var(--sems-text-secondary);
}

.sems-station-card__lines {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
}

.sems-station-card__line {
  display: flex;
  align-items: flex-start;
  gap: 6px;
  margin: 0;
  font-size: var(--sems-text-sm);
  line-height: var(--sems-leading-snug);
  color: var(--sems-text-secondary);
  overflow-wrap: anywhere;
}

.sems-station-card__line .el-icon {
  flex-shrink: 0;
  margin-top: 2px;
  color: var(--sems-text-placeholder);
}

.sems-station-card__empty {
  align-self: flex-start;
  margin: 0;
  padding: 2px 8px;
  border-radius: var(--sems-radius-sm);
  background-color: var(--sems-bg-sunken);
  font-size: var(--sems-text-xs);
  font-weight: 600;
  color: var(--sems-text-secondary);
}

/* 库存为 0：数字与名称灰显，不抢主色 */
.sems-station-card.is-empty .sems-station-card__num {
  color: var(--sems-text-placeholder);
}

.sems-station-card.is-empty .sems-station-card__name {
  color: var(--sems-text-regular);
}
</style>
