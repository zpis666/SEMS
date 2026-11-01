<script setup>
import { computed, watch } from 'vue'
import CodeText from '@/components/CodeText.vue'
import OrderStatusTag from '@/components/OrderStatusTag.vue'
import PageState from '@/components/PageState.vue'
import Timeline from '@/components/Timeline.vue'
import { getOrderDetail } from '@/api/order'
import { EXPRESS_COMPANY, ORDER_TYPE, enumLabel } from '@/constants/enums'
import { useBreakpoint } from '@/utils/useBreakpoint'
import { formatDateTime } from '@/utils/format'
import { useAsyncData } from '@/views/platform/useAsyncData'
import { usePlatformStations } from '@/views/platform/usePlatformStations'

// 订单详情抽屉（PG-22）：订单字段 + 袋流转时间线（复用 Timeline 组件）。
const props = defineProps({
  modelValue: {
    type: Boolean,
    default: false,
  },
  orderNo: {
    type: String,
    default: '',
  },
})

defineEmits(['update:modelValue'])

const { isMobile } = useBreakpoint()
const stations = usePlatformStations()
const detail = useAsyncData(() => getOrderDetail(props.orderNo, { silent: true }))

watch(
  () => [props.modelValue, props.orderNo],
  ([open, no]) => {
    if (open && no) {
      detail.load()
      stations.load()
    }
  },
)

const order = computed(() => detail.data.value?.order ?? null)
const timeline = computed(() => detail.data.value?.timeline ?? [])

const fields = computed(() => {
  const o = order.value
  if (!o) return []
  return [
    { label: '用户 ID', value: o.userId },
    { label: '取袋站点', value: stations.nameOf(o.borrowStationId) },
    { label: '归还站点', value: o.returnStationId ? stations.nameOf(o.returnStationId) : '—' },
    { label: '回收站点', value: o.recycleStationId ? stations.nameOf(o.recycleStationId) : '—' },
    { label: '取件码', value: o.pickupCodes || '—' },
    { label: '件数', value: o.parcelCount ?? '—' },
    { label: '快递公司', value: o.expressCompany ? enumLabel(EXPRESS_COMPANY, o.expressCompany) : '—' },
    { label: '运单号', value: o.trackingNo || '—' },
    { label: '收件人', value: o.recipientName || '—' },
    { label: '收件人手机', value: o.recipientPhoneMask || '—' },
    { label: '取袋时间', value: formatDateTime(o.borrowedAt) },
    { label: '启用时间', value: formatDateTime(o.startedAt) },
    { label: '申报归还', value: formatDateTime(o.returnDeclaredAt) },
    { label: '完成时间', value: formatDateTime(o.finishedAt) },
    { label: '撤回时间', value: formatDateTime(o.cancelledAt) },
    { label: '遗失时间', value: formatDateTime(o.lostAt) },
    { label: '遗失原因', value: o.lostReason || '—' },
  ]
})
</script>

<template>
  <el-drawer
    :model-value="modelValue"
    title="订单详情"
    :size="isMobile ? '100%' : '560px'"
    @update:model-value="(value) => $emit('update:modelValue', value)"
  >
    <PageState
      :loading="detail.loading.value && !detail.data.value"
      :error="detail.error.value"
      :empty="false"
      @retry="detail.load"
    >
      <div
        v-if="order"
        class="sems-order-detail"
      >
        <section class="sems-order-detail__section">
          <div class="sems-order-detail__head">
            <CodeText :value="order.orderNo" />
            <OrderStatusTag
              :status="order.status"
              :overdue="order.overdueFlag === true"
            />
          </div>
          <dl class="sems-order-detail__fields">
            <dt>订单类型</dt>
            <dd>{{ enumLabel(ORDER_TYPE, order.orderType) }}</dd>
            <dt>袋码</dt>
            <dd><CodeText :value="order.bagCode" /></dd>
            <template
              v-for="field in fields"
              :key="field.label"
            >
              <dt>{{ field.label }}</dt>
              <dd>{{ field.value }}</dd>
            </template>
          </dl>
        </section>

        <section class="sems-order-detail__section">
          <h3 class="sems-order-detail__title">
            流转时间线
          </h3>
          <Timeline :items="timeline" />
        </section>
      </div>
    </PageState>
  </el-drawer>
</template>

<style scoped>
.sems-order-detail {
  display: flex;
  flex-direction: column;
  gap: var(--sems-space-5);
}

.sems-order-detail__head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--sems-space-2);
  margin-bottom: var(--sems-space-3);
}

.sems-order-detail__title {
  margin: 0 0 var(--sems-space-3);
  font-size: 16px;
  font-weight: 600;
  color: var(--sems-text-primary);
}

.sems-order-detail__fields {
  display: grid;
  grid-template-columns: 96px minmax(0, 1fr);
  gap: var(--sems-space-2) var(--sems-space-3);
  margin: 0;
}

.sems-order-detail__fields dt {
  color: var(--sems-text-secondary);
}

.sems-order-detail__fields dd {
  margin: 0;
  min-width: 0;
  color: var(--sems-text-regular);
  overflow-wrap: anywhere;
}
</style>
