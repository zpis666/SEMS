<script setup>
import { computed, ref, watch } from 'vue'
import { ArrowRight } from '@element-plus/icons-vue'
import BagStatusTag from '@/components/BagStatusTag.vue'
import { useGsap } from '@/utils/useGsap'
import { gsap } from '@/utils/gsap'
import { bagEventLabel, enumLabel, ROLE } from '@/constants/enums'
import { formatDateTime } from '@/utils/format'

// 流转时间线（订单详情、袋追溯共用，SDS 10.8）。
// 字段兼容两套后端 VO：TimelineVO（time、stationId、operatorRole）与 BagTraceVO（createdAt、stationName、operatorNickname）。
// 记录按时间正序排列，最后一条是"当前所在"，用实心节点与主色标出；其余为空心节点。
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

const root = ref(null)

// 新的一批记录整体错落出现（每条 70ms）；同一批记录的增删不重播
const { runOr } = useGsap(root)
let shownCount = 0

watch(
  rows,
  (next) => {
    // 追加记录：只让新增的那几条入场；整体换了对象（详情页切换）才全部重播
    const from = next.length >= shownCount && shownCount > 0 ? shownCount : 0
    shownCount = next.length
    if (from >= next.length) return
    runOr(
      () => {
        const items = root.value?.querySelectorAll('.sems-timeline__item')
        const fresh = items ? Array.from(items).slice(from) : []
        if (fresh.length) gsap.from(fresh, { y: 12, autoAlpha: 0, duration: 0.6, stagger: 0.07, ease: 'sems-out', clearProps: 'transform,opacity,visibility' })
      },
      () => {},
    )
  },
  { immediate: true, flush: 'post' },
)
</script>

<template>
  <div
    ref="root"
    class="sems-timeline"
  >
    <ol
      v-if="rows.length"
      class="sems-timeline__list"
    >
      <li
        v-for="(row, index) in rows"
        :key="index"
        class="sems-timeline__item"
        :class="{ 'is-latest': index === rows.length - 1 }"
      >
        <span
          class="sems-timeline__node"
          aria-hidden="true"
        />
        <div class="sems-timeline__time sems-num">
          {{ row.time }}
        </div>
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
          class="sems-timeline__meta"
        >
          {{ [row.place, row.operator].filter(Boolean).join(' · ') }}
        </div>
        <p
          v-if="row.remark"
          class="sems-timeline__remark"
        >
          {{ row.remark }}
        </p>
      </li>
    </ol>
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

.sems-timeline__list {
  display: flex;
  flex-direction: column;
  gap: var(--sems-space-4);
  margin: 0;
  padding: 0;
  list-style: none;
}

.sems-timeline__item {
  position: relative;
  padding-left: var(--sems-space-5);
  min-width: 0;
}

/* 竖线：贯穿整条记录，最后一条只画到节点下方一点 */
.sems-timeline__item::before {
  content: "";
  position: absolute;
  top: 14px;
  bottom: calc(-1 * var(--sems-space-4));
  left: 4px;
  width: 1px;
  background-color: var(--sems-border);
}

.sems-timeline__item.is-latest::before {
  display: none;
}

.sems-timeline__node {
  position: absolute;
  top: 5px;
  left: 0;
  width: 9px;
  height: 9px;
  box-sizing: border-box;
  border: 2px solid var(--sems-border-strong);
  border-radius: 50%;
  background-color: var(--sems-bg-card);
}

.sems-timeline__item.is-latest .sems-timeline__node {
  border-color: var(--sems-color-primary);
  background-color: var(--sems-color-primary);
  box-shadow: 0 0 0 4px var(--sems-color-primary-soft);
}

.sems-timeline__time {
  font-size: var(--sems-text-xs);
  line-height: var(--sems-leading-snug);
  color: var(--sems-text-secondary);
}

.sems-timeline__head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--sems-space-2);
  margin-top: 2px;
}

.sems-timeline__event {
  font-size: var(--sems-text-base);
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

.sems-timeline__meta {
  margin-top: 2px;
  font-size: var(--sems-text-sm);
  color: var(--sems-text-secondary);
}

.sems-timeline__remark {
  margin: var(--sems-space-1) 0 0;
  font-size: var(--sems-text-sm);
  color: var(--sems-text-regular);
  word-break: break-all;
}
</style>
