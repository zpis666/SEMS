<script setup>
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { ArrowRight, Camera } from '@element-plus/icons-vue'
import PageState from '@/components/PageState.vue'
import { listMyOrders } from '@/api/order'
import { listStations } from '@/api/station'
import { useWsEvent } from '@/utils/useWsEvent'
import { gsap, REDUCE_MOTION_QUERY } from '@/utils/gsap'
import { useGsap } from '@/utils/useGsap'
import { tweenDisplayNumber } from '@/utils/motion'
import { FALLBACK_TEXT } from '@/constants/errors'
import { MAX_HOLDING } from '@/constants/limits'
import OrderCard from './components/OrderCard.vue'
import StationCard from './components/StationCard.vue'
import {
  HOME_ORDER_LIMIT,
  IN_PROGRESS_STATUSES,
  ORDER_PAGE_SIZE,
  sortByBorrowedAt,
  stationLabel,
  stationNameMap,
} from './userView'

// PG-05 首页（FR-M2-01、FR-M5-01、FR-M5-06）：在持卡 → 进行中订单 → 附近站点（可用库存）。
// 在持数来自 /orders/mine 的 holdingCount（基线 4.2 额度口径）；进行中订单按状态分别请求后合并。
const holdingCount = ref(null)
const inProgress = ref([])
const ordersLoading = ref(false)
const ordersError = ref('')
let ordersSeq = 0

const stations = ref([])
const stationsLoading = ref(false)
const stationsError = ref('')
let stationsSeq = 0

const stationNames = computed(() => stationNameMap(stations.value))

const holdingPercent = computed(() => {
  if (holdingCount.value == null) return 0
  return Math.min(100, (holdingCount.value / MAX_HOLDING) * 100)
})

const holdingFillRatio = computed(() => holdingPercent.value / 100)

const holdingAriaNow = computed(() =>
  holdingCount.value == null ? 0 : Math.min(holdingCount.value, MAX_HOLDING),
)

const holdingHint = computed(() => {
  if (holdingCount.value == null) return ordersLoading.value ? '正在读取在持情况…' : ''
  if (holdingCount.value >= MAX_HOLDING) return '已达上限，请先归还'
  return `还可取 ${MAX_HOLDING - holdingCount.value} 只`
})

const countText = computed(() => (holdingCount.value == null ? '—' : String(holdingCount.value)))

// 在持卡是本页唯一的"时刻"：进度条从 0 走到当前在持比例，大号数字同步补间。
// 进度条轨道高度不变，填充只动 scaleX；数字用 tweenDisplayNumber 与动画同长，避免节奏错位。
const root = ref(null)
const countRef = ref(null)
const fillRef = ref(null)
const shownCount = ref('—')
const { runOr } = useGsap(root)
let countTween = null
let barTween = null
let lastCount = null

function stopTweens() {
  countTween?.kill()
  barTween?.kill()
  countTween = null
  barTween = null
}

// 不播放动画时的完成态：数字直接落值，进度条回到 CSS 变量终态（移除 GSAP 留下的内联 transform）
function settleHolding(text) {
  stopTweens()
  shownCount.value = text
  if (fillRef.value) gsap.set(fillRef.value, { clearProps: 'transform' })
}

function syncHolding(next) {
  if (next == null) {
    lastCount = null
    settleHolding('—')
    return
  }
  if (lastCount === next) {
    shownCount.value = String(next)
    return
  }
  const previous = lastCount
  lastCount = next

  const text = String(next)
  const fromText = previous == null ? '0' : String(previous)
  const fromRatio = previous == null ? 0 : Math.min(1, previous / MAX_HOLDING)
  const toRatio = Math.min(1, next / MAX_HOLDING)

  runOr(
    () => {
      stopTweens()
      shownCount.value = fromText
      countTween = tweenDisplayNumber({
        from: fromText,
        to: text,
        duration: 0.9,
        onUpdate: (value) => {
          shownCount.value = value
        },
        onComplete: () => {
          shownCount.value = text
          countTween = null
        },
      })
      if (fillRef.value) {
        barTween = gsap.fromTo(
          fillRef.value,
          { scaleX: fromRatio },
          {
            scaleX: toRatio,
            duration: 0.9,
            ease: 'sems-soft',
            clearProps: 'transform',
            onComplete: () => {
              barTween = null
            },
          },
        )
      }
    },
    () => {
      settleHolding(text)
    },
  )
}

watch(holdingCount, syncHolding, { immediate: true })

// 运行中切到"减弱动态效果"：useGsap 会 revert 上下文，这里把数字补回终值，进度条由 CSS 变量保持终态
let mql = null
function onMotionPreferenceChange(event) {
  if (!event.matches) return
  settleHolding(countText.value)
}

onMounted(() => {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return
  mql = window.matchMedia(REDUCE_MOTION_QUERY)
  if (typeof mql.addEventListener === 'function') mql.addEventListener('change', onMotionPreferenceChange)
  else if (typeof mql.addListener === 'function') mql.addListener(onMotionPreferenceChange)
})

onUnmounted(() => {
  stopTweens()
  if (!mql) return
  if (typeof mql.removeEventListener === 'function') mql.removeEventListener('change', onMotionPreferenceChange)
  else if (typeof mql.removeListener === 'function') mql.removeListener(onMotionPreferenceChange)
  mql = null
})

async function loadOrders() {
  const current = ++ordersSeq
  ordersLoading.value = true
  ordersError.value = ''
  try {
    const pages = await Promise.all(
      IN_PROGRESS_STATUSES.map((status) =>
        listMyOrders({ status, pageNum: 1, pageSize: ORDER_PAGE_SIZE }, { silent: true }),
      ),
    )
    if (current !== ordersSeq) return
    // holdingCount 与查询状态无关，取任一页即可
    holdingCount.value = pages[0]?.holdingCount ?? 0
    inProgress.value = sortByBorrowedAt(pages.flatMap((page) => page?.records ?? [])).slice(0, HOME_ORDER_LIMIT)
  } catch (err) {
    if (current === ordersSeq) ordersError.value = err?.message || FALLBACK_TEXT
  } finally {
    if (current === ordersSeq) ordersLoading.value = false
  }
}

async function loadStations() {
  const current = ++stationsSeq
  stationsLoading.value = true
  stationsError.value = ''
  try {
    const list = await listStations({ silent: true })
    if (current !== stationsSeq) return
    stations.value = list ?? []
  } catch (err) {
    if (current === stationsSeq) stationsError.value = err?.message || FALLBACK_TEXT
  } finally {
    if (current === stationsSeq) stationsLoading.value = false
  }
}

function reloadAll() {
  loadOrders()
  loadStations()
}

// 实时刷新（SDS 10.6.1）：库存变化重拉站点，订单变化重拉进行中订单，重连后全部重拉
useWsEvent('STOCK_CHANGED', loadStations)
useWsEvent('ORDER_CHANGED', loadOrders)
useWsEvent('ws:resync', reloadAll)

onMounted(reloadAll)
</script>

<template>
  <div
    ref="root"
    class="sems-home"
  >
    <section
      class="sems-ink sems-holding"
      aria-label="在持袋数"
    >
      <div class="sems-holding__top">
        <div class="sems-holding__heading">
          <p class="sems-holding__eyebrow">
            在持袋数
          </p>
          <p class="sems-holding__cap">
            C-01 上限 {{ MAX_HOLDING }} 只
          </p>
        </div>
        <router-link
          class="sems-holding__link"
          to="/m/orders"
        >
          <span>进行中订单</span>
          <el-icon :size="14"><ArrowRight /></el-icon>
        </router-link>
      </div>

      <div class="sems-holding__count">
        <span
          ref="countRef"
          class="sems-holding__num sems-num"
        >{{ shownCount }}</span>
        <span class="sems-holding__max sems-num">/ {{ MAX_HOLDING }}</span>
      </div>

      <div
        class="sems-meter sems-meter--lg sems-meter--ink sems-holding__bar"
        role="progressbar"
        aria-label="在持袋数占上限比例"
        aria-valuemin="0"
        :aria-valuemax="MAX_HOLDING"
        :aria-valuenow="holdingAriaNow"
      >
        <span
          ref="fillRef"
          class="sems-meter__fill sems-holding__fill"
          :style="{ '--sems-holding-ratio': String(holdingFillRatio) }"
        />
      </div>

      <p class="sems-holding__hint">
        {{ holdingHint }}
      </p>

      <router-link
        class="sems-holding__scan"
        to="/m/scan"
      >
        <el-icon :size="18"><Camera /></el-icon>
        <span>扫码取袋</span>
      </router-link>
    </section>

    <section
      v-if="ordersError || inProgress.length"
      class="sems-home__section"
    >
      <div class="sems-home__section-head">
        <h2 class="sems-home__section-title">
          进行中订单
        </h2>
        <router-link
          class="sems-link sems-home__section-link"
          to="/m/orders"
        >
          全部订单
        </router-link>
      </div>
      <PageState
        :error="ordersError"
        :loading="ordersLoading"
        :empty="false"
        @retry="loadOrders"
      >
        <ul class="sems-home__list">
          <li
            v-for="order in inProgress"
            :key="order.orderNo"
          >
            <OrderCard
              :order="order"
              :station-label="stationLabel(stationNames, order.borrowStationId)"
            />
          </li>
        </ul>
      </PageState>
    </section>

    <section class="sems-home__section">
      <div class="sems-home__section-head">
        <h2 class="sems-home__section-title">
          附近站点
        </h2>
        <span class="sems-home__section-sub">可用库存实时更新</span>
      </div>
      <PageState
        :error="stationsError"
        :loading="stationsLoading"
        :empty="!stations.length"
        empty-glyph="bag"
        empty-text="暂无可用站点"
        @retry="loadStations"
      >
        <ul class="sems-home__list">
          <li
            v-for="station in stations"
            :key="station.id"
          >
            <StationCard :station="station" />
          </li>
        </ul>
      </PageState>
    </section>
  </div>
</template>

<style scoped>
.sems-home {
  display: flex;
  flex-direction: column;
  gap: var(--sems-space-4);
  min-width: 0;
}

/* 在持卡：首页唯一大面积深墨色块（视觉规范第 4 节），亮青只给进度条 */
.sems-holding {
  display: flex;
  flex-direction: column;
  gap: var(--sems-space-3);
  padding: var(--sems-space-5) var(--sems-space-4) var(--sems-space-4);
  border-radius: var(--sems-radius-lg);
}

.sems-holding__top {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--sems-space-3);
}

.sems-holding__heading {
  min-width: 0;
}

.sems-holding__eyebrow {
  margin: 0;
  font-size: var(--sems-text-md);
  font-weight: 600;
  line-height: var(--sems-leading-snug);
  color: var(--sems-on-ink);
}

.sems-holding__cap {
  margin: 2px 0 0;
  font-size: var(--sems-text-xs);
  line-height: var(--sems-leading-snug);
  color: var(--sems-on-ink-muted);
}

.sems-holding__link {
  display: inline-flex;
  flex-shrink: 0;
  align-items: center;
  gap: 2px;
  min-height: 44px;
  margin: -10px -6px 0 0;
  padding: 0 6px;
  border-radius: var(--sems-radius-md);
  font-size: var(--sems-text-sm);
  font-weight: 600;
  color: var(--sems-on-ink);
  text-decoration: none;
  transition: color var(--sems-dur-fast) var(--sems-ease-control);
}

.sems-holding__link:hover {
  color: var(--sems-color-primary-bright);
}

.sems-holding__count {
  display: flex;
  align-items: baseline;
  gap: var(--sems-space-1);
  margin-top: -6px;
}

.sems-holding__num {
  font-size: var(--sems-text-4xl);
  font-weight: 600;
  line-height: var(--sems-leading-tight);
  letter-spacing: -0.02em;
  color: var(--sems-on-ink);
}

.sems-holding__max {
  font-size: var(--sems-text-lg);
  line-height: var(--sems-leading-tight);
  color: var(--sems-on-ink-muted);
}

.sems-holding__bar {
  width: 100%;
}

/* 进度条终态由 CSS 变量兜底：GSAP 动画结束后清除内联 transform，仍落在当前比例 */
.sems-holding__fill {
  transform: scaleX(var(--sems-holding-ratio, 0));
}

.sems-holding__hint {
  margin: -2px 0 0;
  min-height: 20px;
  font-size: var(--sems-text-sm);
  line-height: var(--sems-leading-snug);
  color: var(--sems-on-ink-muted);
}

.sems-holding__scan {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: var(--sems-space-2);
  width: 100%;
  height: 44px;
  border-radius: var(--sems-radius-md);
  background-color: var(--sems-bg-card);
  color: var(--sems-color-primary);
  font-size: var(--sems-text-base);
  font-weight: 600;
  text-decoration: none;
  transition:
    background-color var(--sems-dur-fast) var(--sems-ease-control),
    color var(--sems-dur-fast) var(--sems-ease-control);
}

.sems-holding__scan:hover {
  background-color: var(--sems-color-primary-soft);
  color: var(--sems-color-primary-dark);
}

.sems-holding__scan:focus-visible,
.sems-holding__link:focus-visible {
  outline: 2px solid var(--sems-color-primary-bright);
  outline-offset: 2px;
}

.sems-home__section {
  display: flex;
  flex-direction: column;
  gap: var(--sems-space-3);
  min-width: 0;
}

.sems-home__section-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: var(--sems-space-2);
  min-width: 0;
}

.sems-home__section-title {
  margin: 0;
  font-size: var(--sems-text-lg);
  font-weight: 600;
  line-height: var(--sems-leading-snug);
  color: var(--sems-text-primary);
}

.sems-home__section-link {
  flex-shrink: 0;
  min-height: 44px;
  align-items: center;
  font-size: var(--sems-text-sm);
}

.sems-home__section-sub {
  font-size: var(--sems-text-xs);
  color: var(--sems-text-secondary);
}

.sems-home__list {
  display: flex;
  flex-direction: column;
  gap: var(--sems-space-3);
  margin: 0;
  padding: 0;
  list-style: none;
  min-width: 0;
}

.sems-home__list > li {
  min-width: 0;
}

/* 共享 EmptyGlyph 的根样式（width/height: 100%）会盖过 patterns 的 72px，这里限定空态小图尺寸 */
.sems-home :deep(.sems-empty__glyph) {
  width: 72px;
  height: 72px;
}
</style>
