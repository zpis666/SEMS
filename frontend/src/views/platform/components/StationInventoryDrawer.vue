<script setup>
import { computed, watch } from 'vue'
import BagStatusTag from '@/components/BagStatusTag.vue'
import PageState from '@/components/PageState.vue'
import { getStationInventory } from '@/api/station'
import { BAG_STATUS } from '@/constants/status'
import { useBreakpoint } from '@/utils/useBreakpoint'
import { useAsyncData } from '@/views/platform/useAsyncData'
import { isBelowWarning } from '@/views/platform/platformRules'

// 站点库存明细抽屉（PG-20，FR-M3-03）：8 个袋状态的数量以标签 + 数字条形展示
const props = defineProps({
  modelValue: {
    type: Boolean,
    default: false,
  },
  station: {
    type: Object,
    default: null,
  },
})

defineEmits(['update:modelValue'])

const { isMobile } = useBreakpoint()
const inventory = useAsyncData(() => getStationInventory(props.station.id, { silent: true }))

watch(
  () => [props.modelValue, props.station?.id],
  ([open, id]) => {
    if (open && id !== undefined && id !== null) inventory.load()
  },
)

const rows = computed(() => {
  const counts = inventory.data.value?.counts ?? {}
  const values = Object.keys(BAG_STATUS).map((status) => Number(counts[status] ?? 0))
  const max = Math.max(1, ...values)
  return Object.keys(BAG_STATUS).map((status, index) => ({
    status,
    count: values[index],
    percent: Math.round((values[index] / max) * 100),
  }))
})

const belowWarning = computed(() => {
  const data = inventory.data.value
  return data ? isBelowWarning({ available: data.available, warnThreshold: data.warnThreshold }) : false
})
</script>

<template>
  <el-drawer
    :model-value="modelValue"
    :title="station ? `${station.name} · 库存明细` : '库存明细'"
    :size="isMobile ? '100%' : '420px'"
    @update:model-value="(value) => $emit('update:modelValue', value)"
  >
    <PageState
      :loading="inventory.loading.value && !inventory.data.value"
      :error="inventory.error.value"
      :empty="false"
      @retry="inventory.load"
    >
      <div
        v-if="inventory.data.value"
        class="sems-inv"
      >
        <div class="sems-inv__summary">
          <div class="sems-inv__cell">
            <span class="sems-muted">可用库存</span>
            <strong class="sems-num">{{ inventory.data.value.available }}</strong>
          </div>
          <div class="sems-inv__cell">
            <span class="sems-muted">预警阈值</span>
            <strong class="sems-num">{{ inventory.data.value.warnThreshold }}</strong>
          </div>
          <div class="sems-inv__cell">
            <span class="sems-muted">预警状态</span>
            <el-tag
              :type="belowWarning ? 'danger' : 'success'"
              effect="light"
              size="small"
            >
              {{ belowWarning ? '低于预警' : '正常' }}
            </el-tag>
          </div>
        </div>

        <ul class="sems-inv__list">
          <li
            v-for="row in rows"
            :key="row.status"
            class="sems-inv__row"
          >
            <BagStatusTag :status="row.status" />
            <span class="sems-num sems-inv__count">{{ row.count }}</span>
            <div
              class="sems-inv__bar"
              aria-hidden="true"
            >
              <div
                class="sems-inv__fill"
                :style="{ width: `${row.percent}%` }"
              />
            </div>
          </li>
        </ul>
      </div>
    </PageState>
  </el-drawer>
</template>

<style scoped>
.sems-inv {
  display: flex;
  flex-direction: column;
  gap: var(--sems-space-4);
}

.sems-inv__summary {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: var(--sems-space-2);
}

.sems-inv__cell {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: var(--sems-space-1);
  padding: var(--sems-space-3);
  border-radius: var(--sems-radius-md);
  background-color: var(--sems-bg-page);
  min-width: 0;
}

.sems-inv__cell strong {
  font-size: 20px;
  font-weight: 600;
  color: var(--sems-text-primary);
}

.sems-inv__list {
  display: flex;
  flex-direction: column;
  gap: var(--sems-space-3);
  margin: 0;
  padding: 0;
  list-style: none;
}

.sems-inv__row {
  display: grid;
  grid-template-columns: minmax(0, 150px) 48px minmax(0, 1fr);
  align-items: center;
  gap: var(--sems-space-2);
}

.sems-inv__count {
  font-weight: 600;
  text-align: right;
}

.sems-inv__bar {
  height: 8px;
  border-radius: var(--sems-radius-sm);
  background-color: var(--sems-bg-page);
  overflow: hidden;
}

.sems-inv__fill {
  height: 100%;
  border-radius: var(--sems-radius-sm);
  background-color: var(--sems-color-primary);
}

@media (max-width: 767px) {
  .sems-inv__summary {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }

  .sems-inv__row {
    grid-template-columns: minmax(0, 1fr) 40px;
  }

  .sems-inv__bar {
    grid-column: 1 / -1;
  }
}
</style>
