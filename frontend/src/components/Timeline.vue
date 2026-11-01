<script setup>
import { computed } from 'vue'
import { ArrowRight } from '@element-plus/icons-vue'
import BagStatusTag from '@/components/BagStatusTag.vue'
import { bagEventLabel, enumLabel, ROLE } from '@/constants/enums'
import { formatDateTime } from '@/utils/format'

// 流转时间线（订单详情、袋追溯共用，SDS 10.8）。
// 字段兼容两套后端 VO：TimelineVO（time、stationId、operatorRole）与 BagTraceVO（createdAt、stationName、operatorNickname）。
const props = defineProps({
  items: {
    type: Array,
    default: () => [],
  },
})

const rows = computed(() =>
  props.items.map((item) => ({
    time: formatDateTime(item.time ?? item.createdAt),
    eventLabel: bagEventLabel(item.event, item.fromStatus),
    fromStatus: item.fromStatus ?? '',
    toStatus: item.toStatus ?? '',
    place: item.stationName || (item.stationId != null ? `站点 ${item.stationId}` : ''),
    operator: item.operatorNickname || enumLabel(ROLE, item.operatorRole),
    remark: item.remark ?? '',
  })),
)
</script>

<template>
  <div class="sems-timeline">
    <el-timeline v-if="rows.length">
      <el-timeline-item
        v-for="(row, index) in rows"
        :key="index"
        :timestamp="row.time"
        placement="top"
      >
        <div class="sems-timeline__head">
          <strong class="sems-timeline__event">{{ row.eventLabel }}</strong>
          <span class="sems-timeline__status">
            <BagStatusTag
              v-if="row.fromStatus"
              :status="row.fromStatus"
            />
            <el-icon
              v-if="row.fromStatus && row.toStatus"
              class="sems-timeline__arrow"
            >
              <ArrowRight />
            </el-icon>
            <BagStatusTag
              v-if="row.toStatus"
              :status="row.toStatus"
            />
          </span>
        </div>
        <div
          v-if="row.place || row.operator"
          class="sems-muted"
        >
          {{ [row.place, row.operator].filter(Boolean).join(' · ') }}
        </div>
        <p
          v-if="row.remark"
          class="sems-timeline__remark"
        >
          {{ row.remark }}
        </p>
      </el-timeline-item>
    </el-timeline>
    <p
      v-else
      class="sems-muted"
    >
      暂无流转记录
    </p>
  </div>
</template>

<style scoped>
.sems-timeline {
  min-width: 0;
}

.sems-timeline__head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--sems-space-2);
}

.sems-timeline__event {
  font-weight: 600;
  color: var(--sems-text-primary);
}

.sems-timeline__status {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--sems-space-1);
}

.sems-timeline__arrow {
  color: var(--sems-text-placeholder);
}

.sems-timeline__remark {
  margin: var(--sems-space-1) 0 0;
  color: var(--sems-text-regular);
  word-break: break-all;
}
</style>
