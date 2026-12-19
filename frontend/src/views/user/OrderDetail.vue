<script setup>
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import PageState from '@/components/PageState.vue'
import ResultCard from '@/components/ResultCard.vue'
import StationSelect from '@/components/StationSelect.vue'
import Timeline from '@/components/Timeline.vue'
import { cancelOrder, declareReturn, getOrderDetail } from '@/api/order'
import { listStations } from '@/api/station'
import { useWsEvent } from '@/utils/useWsEvent'
import { gsap } from '@/utils/gsap'
import { useGsap } from '@/utils/useGsap'
import { FALLBACK_TEXT } from '@/constants/errors'
import { stationLabel, stationNameMap } from './userView'
import OrderInfoCard from './components/OrderInfoCard.vue'
import StartOrderForm from './components/StartOrderForm.vue'

// PG-08 订单详情（FR-M2-04~FR-M2-07、FR-M5-02、FR-M5-06）：
// 上部订单信息 → 中部流转时间线 → 下部按订单状态显示操作区（SDS 10.6.1）。
const route = useRoute()
const router = useRouter()

const orderNo = computed(() => String(route.params.orderNo ?? ''))
const detail = ref(null)
const loading = ref(false)
const loadError = ref(null)
const stations = ref([])
const returnStationId = ref(null)
const returnSelect = ref(null)
const declaring = ref(false)
const cancelling = ref(false)
const actionError = ref('')
let seq = 0

const root = ref(null)
const flashRef = ref(null)
const { runOr } = useGsap(root)

const order = computed(() => detail.value?.order ?? null)
const stationNames = computed(() => stationNameMap(stations.value))
const borrowStationText = computed(() => stationLabel(stationNames.value, order.value?.borrowStationId))
const returnStationText = computed(() => stationLabel(stationNames.value, order.value?.returnStationId))
// 时间线的站点名称与订单卡一致（TimelineVO 只有 stationId）
const timelineItems = computed(() =>
  (detail.value?.timeline ?? []).map((item) => ({
    ...item,
    stationName: stationNames.value[item.stationId] ?? '',
  })),
)

// 2002：他人订单（水平越权）单独展示无权限说明，不提供重试
const forbidden = computed(() => loadError.value?.code === 2002)
const errorMessage = computed(() => (loadError.value ? loadError.value.message || FALLBACK_TEXT : ''))

// 订单状态变化（启用登记、申报归还、站点回收、实时推送）时，在信息卡上给一次浅青闪烁作为反馈
let lastStatus = null
watch(
  () => order.value?.status,
  async (next) => {
    if (!next) return
    if (lastStatus === null || lastStatus === next) {
      lastStatus = next
      return
    }
    lastStatus = next
    await nextTick()
    runOr(
      () => {
        if (!flashRef.value) return
        gsap.fromTo(
          flashRef.value,
          { opacity: 0 },
          { opacity: 0.55, duration: 0.22, ease: 'sems-control', yoyo: true, repeat: 1, clearProps: 'opacity' },
        )
      },
      () => {},
    )
  },
  { flush: 'post' },
)

async function reload() {
  const current = ++seq
  loading.value = true
  try {
    const res = await getOrderDetail(orderNo.value, { silent: true })
    if (current !== seq) return
    detail.value = res
    loadError.value = null
  } catch (err) {
    if (current !== seq) return
    loadError.value = err
  } finally {
    if (current === seq) loading.value = false
  }
}

async function loadStations() {
  try {
    stations.value = (await listStations({ silent: true })) ?? []
  } catch {
    // 站点名称只是展示补充：失败时显示站点编号
  }
}

function goList() {
  router.replace({ path: '/m/orders' })
}

// 撤回（T03）：二次确认，文案提示把袋子放回原站点货架
async function confirmCancel() {
  try {
    await ElMessageBox.confirm(
      '撤回后订单取消、袋子释放。请将袋子放回原站点货架后再确认撤回。',
      '撤回取袋',
      { type: 'warning', confirmButtonText: '确认撤回', cancelButtonText: '暂不撤回' },
    )
  } catch {
    return
  }
  cancelling.value = true
  try {
    await cancelOrder(orderNo.value, { silent: true })
    ElMessage.success('已撤回，订单已取消')
    await reload()
  } catch (err) {
    ElMessage.error(err?.message || FALLBACK_TEXT)
    if (err?.code === 4005) await reload()
  } finally {
    cancelling.value = false
  }
}

// 申报归还（T05）：二次确认，选择的站点须启用
async function confirmReturn() {
  if (!returnStationId.value) return
  const name = stationNames.value[returnStationId.value] || `站点 ${returnStationId.value}`
  try {
    await ElMessageBox.confirm(
      `确认将袋子申报归还到「${name}」吗？申报后请到该站点投放袋子，等待站点确认回收。`,
      '申报归还',
      { type: 'warning', confirmButtonText: '确认申报', cancelButtonText: '再想想' },
    )
  } catch {
    return
  }
  declaring.value = true
  actionError.value = ''
  try {
    await declareReturn(orderNo.value, { returnStationId: returnStationId.value }, { silent: true })
    ElMessage.success('已申报归还，等待站点确认回收')
    returnStationId.value = null
    await reload()
  } catch (err) {
    actionError.value = err?.message || FALLBACK_TEXT
    // 站点停用（4009）：刷新站点列表，让用户重新选择
    if (err?.code === 4009) returnSelect.value?.reload()
    if (err?.code === 4005) await reload()
  } finally {
    declaring.value = false
  }
}

// 订单状态被他人处理（ORDER_CHANGED 且订单号匹配）时重拉详情（PG-08）
useWsEvent('ORDER_CHANGED', (data) => {
  if (data?.orderNo === orderNo.value) reload()
})
useWsEvent('ws:resync', reload)

watch(orderNo, () => {
  lastStatus = null
  detail.value = null
  loadError.value = null
  actionError.value = ''
  reload()
})

onMounted(() => {
  reload()
  loadStations()
})
</script>

<template>
  <div
    ref="root"
    class="sems-order-detail"
  >
    <ResultCard
      v-if="forbidden"
      type="error"
      title="无权查看该订单"
      :description="errorMessage"
    >
      <template #actions>
        <el-button
          type="primary"
          @click="goList"
        >
          返回我的订单
        </el-button>
      </template>
    </ResultCard>

    <PageState
      v-else
      :loading="loading"
      :error="errorMessage"
      :empty="!order"
      empty-glyph="order"
      empty-text="订单信息暂不可用"
      @retry="reload"
    >
      <div
        v-if="order"
        class="sems-order-detail__body"
      >
        <div class="sems-order-detail__info-wrap">
          <OrderInfoCard
            :order="order"
            :borrow-station="borrowStationText"
            :return-station="returnStationText"
          />
          <span
            ref="flashRef"
            class="sems-order-detail__flash"
            aria-hidden="true"
          />
        </div>

        <section class="sems-card sems-order-detail__block">
          <h2 class="sems-order-detail__title">
            流转记录
          </h2>
          <Timeline :items="timelineItems" />
        </section>

        <section class="sems-card sems-order-detail__block">
          <h2 class="sems-order-detail__title">
            操作
          </h2>

          <template v-if="order.status === 'PENDING_USE'">
            <p class="sems-order-detail__lead">
              请在使用前完成启用登记。取件用袋填写取件码和件数；寄件用袋填写快递与收件信息。
            </p>
            <StartOrderForm
              :order-no="order.orderNo"
              :order-type="order.orderType"
              @done="reload"
              @reload="reload"
            />
            <div class="sems-order-detail__cancel">
              <el-button
                text
                type="danger"
                :loading="cancelling"
                @click="confirmCancel"
              >
                撤回
              </el-button>
            </div>
          </template>

          <template v-else-if="order.status === 'IN_USE'">
            <p class="sems-order-detail__lead">
              选择归还站点后申报归还，再到该站点投放袋子，由站点确认回收。
            </p>
            <div class="sems-order-detail__field">
              <span class="sems-order-detail__field-label">归还站点</span>
              <StationSelect
                ref="returnSelect"
                v-model="returnStationId"
                placeholder="选择归还站点"
              />
            </div>
            <el-alert
              v-if="actionError"
              type="error"
              :closable="false"
              show-icon
              :title="actionError"
            />
            <el-button
              type="primary"
              class="sems-order-detail__submit"
              :disabled="!returnStationId"
              :loading="declaring"
              @click="confirmReturn"
            >
              申报归还
            </el-button>
          </template>

          <el-alert
            v-else-if="order.status === 'RETURNING'"
            type="info"
            :closable="false"
            show-icon
            :title="`已申报归还到 ${returnStationText}，等待站点确认回收`"
          />

          <p
            v-else
            class="sems-order-detail__lead"
          >
            订单已结束，无需操作。
          </p>
        </section>
      </div>
    </PageState>
  </div>
</template>

<style scoped>
.sems-order-detail {
  display: flex;
  flex-direction: column;
  gap: var(--sems-space-3);
  min-width: 0;
}

/* PageState 的插槽容器不带间距，详情三个区块在这里纵向排布 */
.sems-order-detail__body {
  display: flex;
  flex-direction: column;
  gap: var(--sems-space-3);
  min-width: 0;
}

.sems-order-detail__info-wrap {
  position: relative;
  min-width: 0;
}

.sems-order-detail__flash {
  position: absolute;
  inset: 0;
  border-radius: var(--sems-radius-lg);
  background-color: var(--sems-color-primary-soft);
  opacity: 0;
  pointer-events: none;
}

.sems-order-detail__block {
  display: flex;
  flex-direction: column;
  gap: var(--sems-space-3);
  padding: var(--sems-space-4);
  border-radius: var(--sems-radius-lg);
  min-width: 0;
}

.sems-order-detail__title {
  margin: 0;
  font-size: var(--sems-text-lg);
  font-weight: 600;
  line-height: var(--sems-leading-snug);
  color: var(--sems-text-primary);
}

.sems-order-detail__lead {
  margin: 0;
  font-size: var(--sems-text-sm);
  line-height: var(--sems-leading);
  color: var(--sems-text-secondary);
}

.sems-order-detail__field {
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
}

.sems-order-detail__field-label {
  font-size: var(--sems-text-sm);
  line-height: var(--sems-leading-snug);
  color: var(--sems-text-secondary);
}

.sems-order-detail__field :deep(.sems-station-select) {
  width: 100%;
}

.sems-order-detail__field :deep(.el-select__wrapper) {
  min-height: 44px;
}

.sems-order-detail__cancel {
  display: flex;
  justify-content: center;
  padding-top: var(--sems-space-2);
  border-top: 1px solid var(--sems-border);
}

.sems-order-detail__cancel :deep(.el-button) {
  min-height: 44px;
}

.sems-order-detail__submit {
  width: 100%;
  height: 44px;
}

/* 共享 EmptyGlyph 的根样式（width/height: 100%）会盖过 patterns 的 72px，这里限定空态小图尺寸 */
.sems-order-detail :deep(.sems-empty__glyph) {
  width: 72px;
  height: 72px;
}
</style>
