<script setup>
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import PageHeader from '@/components/PageHeader.vue'
import DispatchForm from '@/views/station/components/DispatchForm.vue'
import ReceiveForm from '@/views/station/components/ReceiveForm.vue'
import StockInForm from '@/views/station/components/StockInForm.vue'
import StockRecordTable from '@/views/station/components/StockRecordTable.vue'
import { createIndicator } from '@/utils/motion'
import { useGsap } from '@/utils/useGsap'
import { useUserStore } from '@/stores/user'
import './station.css'

// PG-11 出入库（FR-M3-05、FR-M3-08、FR-M3-10~FR-M3-12）：四个页签，页签状态同步到 ?tab=，刷新后保持。
// 页签切换只动指示条（createIndicator：x 与 scaleX），不触发整页转场；面板首次激活才挂载并保留状态。
const TABS = [
  { name: 'stock-in', label: '新袋入库' },
  { name: 'dispatch', label: '调拨出库' },
  { name: 'receive', label: '调拨核收' },
  { name: 'records', label: '出入库流水' },
]
const TAB_NAMES = TABS.map((tab) => tab.name)

const route = useRoute()
const router = useRouter()
const user = useUserStore()

const stationId = computed(() => user.profile?.stationId ?? null)

const active = computed({
  get: () => (TAB_NAMES.includes(route.query.tab) ? route.query.tab : 'stock-in'),
  set: (name) => {
    router.replace({ query: { ...route.query, tab: name } })
  },
})

// 已访问过的页签保留挂载（v-show 切换），未访问的不提前发请求
const visitedTabs = ref([active.value])

const root = ref(null)
const indicator = ref(null)
const { runOr } = useGsap(root)

function tabElement(name) {
  return root.value?.querySelector(`.sems-tab[data-tab="${name}"]`) ?? null
}

// 指示条就位/滑动：动效开启时补间（只动 x 与 scaleX），关闭时直接就位
function syncIndicator(animate) {
  const tab = tabElement(active.value)
  const bar = indicator.value
  if (!tab || !bar) return
  const api = createIndicator(bar)
  if (animate) {
    runOr(
      () => api.move(tab),
      () => api.place(tab),
    )
  } else {
    api.place(tab)
  }
}

// 窗口变化或页签文本宽度变化后，指示条重新对齐当前页签（不播放动画）
function onResize() {
  syncIndicator(false)
}

watch(active, async (name) => {
  if (!visitedTabs.value.includes(name)) visitedTabs.value = [...visitedTabs.value, name]
  await nextTick()
  syncIndicator(true)
})

onMounted(async () => {
  await nextTick()
  syncIndicator(false)
  window.addEventListener('resize', onResize)
})

onUnmounted(() => {
  window.removeEventListener('resize', onResize)
})
</script>

<template>
  <div
    ref="root"
    class="sems-page sems-stock"
  >
    <PageHeader
      title="出入库"
      subtitle="新袋入库、调拨出库与核收、出入库流水"
    />

    <div
      class="sems-tabs sems-stock__tabs"
      role="tablist"
      aria-label="出入库功能"
    >
      <button
        v-for="tab in TABS"
        :key="tab.name"
        type="button"
        role="tab"
        class="sems-tab"
        :class="{ 'is-active': active === tab.name }"
        :aria-selected="active === tab.name ? 'true' : 'false'"
        :data-tab="tab.name"
        @click="active = tab.name"
      >
        {{ tab.label }}
      </button>
      <span
        ref="indicator"
        class="sems-tabs__indicator"
        aria-hidden="true"
      />
    </div>

    <div
      v-if="visitedTabs.includes('stock-in')"
      v-show="active === 'stock-in'"
      class="sems-card sems-station-content-card sems-stock__panel"
      role="tabpanel"
    >
      <StockInForm />
    </div>

    <div
      v-if="visitedTabs.includes('dispatch')"
      v-show="active === 'dispatch'"
      class="sems-card sems-station-content-card sems-stock__panel"
      role="tabpanel"
    >
      <DispatchForm
        v-if="stationId != null"
        :station-id="stationId"
      />
      <p
        v-else
        class="sems-muted"
      >
        当前账号未绑定站点，无法办理调拨出库。
      </p>
    </div>

    <div
      v-if="visitedTabs.includes('receive')"
      v-show="active === 'receive'"
      class="sems-card sems-station-content-card sems-stock__panel"
      role="tabpanel"
    >
      <ReceiveForm
        v-if="stationId != null"
        :station-id="stationId"
      />
      <p
        v-else
        class="sems-muted"
      >
        当前账号未绑定站点，无法办理调拨核收。
      </p>
    </div>

    <div
      v-if="visitedTabs.includes('records')"
      v-show="active === 'records'"
      class="sems-card sems-station-content-card sems-stock__panel"
      role="tabpanel"
    >
      <StockRecordTable />
    </div>
  </div>
</template>

<style scoped>
.sems-stock__tabs {
  align-self: flex-start;
  max-width: 100%;
}

.sems-stock__panel {
  min-width: 0;
}

@media (max-width: 767px) {
  .sems-stock__tabs {
    align-self: stretch;
  }
}
</style>
