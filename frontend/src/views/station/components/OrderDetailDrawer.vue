<script setup>
import { computed, ref, watch } from 'vue'
import CodeText from '@/components/CodeText.vue'
import OrderStatusTag from '@/components/OrderStatusTag.vue'
import PageState from '@/components/PageState.vue'
import Timeline from '@/components/Timeline.vue'
import { getOrderDetail } from '@/api/order'
import { useBreakpoint } from '@/utils/useBreakpoint'
import { EXPRESS_COMPANY, ORDER_TYPE, enumLabel } from '@/constants/enums'
import { formatDateTime } from '@/utils/format'
import { notifyError } from '@/views/station/helpers'

// PG-17 订单详情抽屉（只读）：订单字段 + 袋流转时间线（FR-M5-02）。
// 站点名称由页面传入（OrderVO 只有站点 id）。
const props = defineProps({
  modelValue: {
    type: Boolean,
    default: false,
  },
  orderNo: {
    type: String,
    default: '',
  },
  stationNames: {
    type: Object,
    default: () => ({}),
  },
})

const emit = defineEmits(['update:modelValue'])
const { isMobile } = useBreakpoint()

const visible = computed({
  get: () => props.modelValue,
  set: (value) => emit('update:modelValue', value),
})

const order = ref(null)
const timeline = ref([])
const loading = ref(false)
const error = ref('')
let seq = 0

function stationName(id) {
  if (id == null) return '—'
  return props.stationNames[id] ?? `站点 ${id}`
}

async function load() {
  const no = props.orderNo
  if (!no) return
  const current = ++seq
  loading.value = true
  error.value = ''
  try {
    const detail = await getOrderDetail(no, { silent: true })
    if (current !== seq) return
    order.value = detail.order
    timeline.value = detail.timeline ?? []
  } catch (err) {
    if (current !== seq) return
    error.value = err?.message || '订单详情加载失败'
    notifyError(err)
  } finally {
    if (current === seq) loading.value = false
  }
}

function onClosed() {
  seq += 1
  order.value = null
  timeline.value = []
  error.value = ''
}

watch(
  () => [props.modelValue, props.orderNo],
  ([open]) => {
    if (open) load()
  },
)
</script>

<template>
  <el-drawer
    v-model="visible"
    :title="`订单 ${orderNo}`"
    :size="isMobile ? '100%' : '560px'"
    destroy-on-close
    @closed="onClosed"
  >
    <PageState
      :loading="loading"
      :error="error"
      :empty="false"
      @retry="load"
    >
      <div
        v-if="order"
        class="sems-order-drawer"
      >
        <section class="sems-order-drawer__section">
          <h3 class="sems-order-drawer__subtitle">
            订单信息
          </h3>
          <dl class="sems-order-drawer__fields">
            <dt>订单号</dt>
            <dd><CodeText :value="order.orderNo" /></dd>
            <dt>类型</dt>
            <dd>{{ enumLabel(ORDER_TYPE, order.orderType) || '—' }}</dd>
            <dt>状态</dt>
            <dd>
              <OrderStatusTag
                :status="order.status || ''"
                :overdue="order.overdueFlag === true"
              />
            </dd>
            <dt>袋码</dt>
            <dd><CodeText :value="order.bagCode || ''" /></dd>
            <dt>用户</dt>
            <dd>#{{ order.userId ?? '—' }}</dd>
            <dt>取袋站点</dt>
            <dd>{{ stationName(order.borrowStationId) }}</dd>
            <dt>还袋站点</dt>
            <dd>{{ order.returnStationId == null ? '—' : stationName(order.returnStationId) }}</dd>
            <dt>取袋时间</dt>
            <dd>{{ formatDateTime(order.borrowedAt) }}</dd>
            <dt>启用时间</dt>
            <dd>{{ formatDateTime(order.startedAt) }}</dd>
            <dt>申报归还</dt>
            <dd>{{ formatDateTime(order.returnDeclaredAt) }}</dd>
            <dt>完成时间</dt>
            <dd>{{ formatDateTime(order.finishedAt) }}</dd>
            <template v-if="order.orderType === 'PICKUP'">
              <dt>取件码</dt>
              <dd>{{ order.pickupCodes || '—' }}</dd>
              <dt>包裹件数</dt>
              <dd class="sems-num">
                {{ order.parcelCount ?? '—' }}
              </dd>
            </template>
            <template v-else>
              <dt>快递公司</dt>
              <dd>{{ enumLabel(EXPRESS_COMPANY, order.expressCompany) || '—' }}</dd>
              <dt>运单号</dt>
              <dd><CodeText :value="order.trackingNo || ''" /></dd>
              <dt>收件人</dt>
              <dd>{{ order.recipientName || '—' }}（{{ order.recipientPhoneMask || '—' }}）</dd>
            </template>
            <template v-if="order.lostAt">
              <dt>遗失时间</dt>
              <dd>{{ formatDateTime(order.lostAt) }}</dd>
              <dt>遗失说明</dt>
              <dd>{{ order.lostReason || '—' }}</dd>
            </template>
          </dl>
        </section>

        <section class="sems-order-drawer__section">
          <h3 class="sems-order-drawer__subtitle">
            袋流转时间线
          </h3>
          <Timeline :items="timeline" />
        </section>
      </div>
    </PageState>
  </el-drawer>
</template>

<style scoped>
.sems-order-drawer {
  display: flex;
  flex-direction: column;
  gap: var(--sems-space-4);
  min-width: 0;
}

.sems-order-drawer__section {
  min-width: 0;
}

.sems-order-drawer__fields {
  display: grid;
  grid-template-columns: 88px minmax(0, 1fr);
  gap: var(--sems-space-2) var(--sems-space-3);
  margin: 0;
  font-size: var(--sems-text-base);
}

.sems-order-drawer__fields dt {
  color: var(--sems-text-secondary);
  font-size: var(--sems-text-sm);
  line-height: var(--sems-leading);
}

.sems-order-drawer__fields dd {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  min-width: 0;
  margin: 0;
  overflow-wrap: anywhere;
}

.sems-order-drawer__subtitle {
  margin: 0 0 var(--sems-space-3);
  padding-bottom: var(--sems-space-2);
  border-bottom: 1px solid var(--sems-border);
  font-size: var(--sems-text-lg);
  font-weight: 600;
  color: var(--sems-text-primary);
}
</style>
