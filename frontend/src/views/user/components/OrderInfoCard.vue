<script setup>
import CodeText from '@/components/CodeText.vue'
import OrderStatusTag from '@/components/OrderStatusTag.vue'
import { EXPRESS_COMPANY, ORDER_TYPE, enumLabel } from '@/constants/enums'
import { formatDateTime } from '@/utils/format'

// 订单信息卡（PG-08 上部）：字段照 OrderVO；收件人手机号只显示后端返回的掩码（C-29）
defineProps({
  order: {
    type: Object,
    required: true,
  },
  // 站点名称由页面解析后传入（取袋站点、归还站点）
  borrowStation: {
    type: String,
    default: '',
  },
  returnStation: {
    type: String,
    default: '',
  },
})

const isSend = (order) => order.orderType === 'SEND'
</script>

<template>
  <section
    class="sems-card sems-order-info"
    :data-status="order.status"
  >
    <div class="sems-order-info__head">
      <div class="sems-order-info__no">
        <span class="sems-order-info__kicker">订单号</span>
        <CodeText
          :value="order.orderNo"
          copyable
        />
      </div>
      <OrderStatusTag
        :status="order.status"
        :overdue="order.overdueFlag === true"
      />
    </div>

    <dl class="sems-ledger sems-ledger--keep sems-order-info__rows">
      <div class="sems-ledger__row sems-order-info__row">
        <dt>用途</dt>
        <dd>{{ enumLabel(ORDER_TYPE, order.orderType) }}</dd>
      </div>
      <div class="sems-ledger__row sems-order-info__row">
        <dt>袋码</dt>
        <dd><CodeText :value="order.bagCode" /></dd>
      </div>
      <div class="sems-ledger__row sems-order-info__row">
        <dt>取袋站点</dt>
        <dd>{{ borrowStation || '—' }}</dd>
      </div>
      <div class="sems-ledger__row sems-order-info__row">
        <dt>取袋时间</dt>
        <dd class="sems-num">
          {{ formatDateTime(order.borrowedAt) }}
        </dd>
      </div>
      <div
        v-if="order.startedAt"
        class="sems-ledger__row sems-order-info__row"
      >
        <dt>启用时间</dt>
        <dd class="sems-num">
          {{ formatDateTime(order.startedAt) }}
        </dd>
      </div>

      <template v-if="!isSend(order)">
        <div class="sems-ledger__row sems-order-info__row">
          <dt>取件码</dt>
          <dd class="sems-code">
            {{ order.pickupCodes || '—' }}
          </dd>
        </div>
        <div class="sems-ledger__row sems-order-info__row">
          <dt>包裹件数</dt>
          <dd class="sems-num">
            {{ order.parcelCount ?? '—' }}
          </dd>
        </div>
      </template>

      <template v-else>
        <div class="sems-ledger__row sems-order-info__row">
          <dt>快递公司</dt>
          <dd>{{ enumLabel(EXPRESS_COMPANY, order.expressCompany) || '—' }}</dd>
        </div>
        <div class="sems-ledger__row sems-order-info__row">
          <dt>运单号</dt>
          <dd><CodeText :value="order.trackingNo || ''" /></dd>
        </div>
        <div class="sems-ledger__row sems-order-info__row">
          <dt>收件人</dt>
          <dd>{{ order.recipientName || '—' }}</dd>
        </div>
        <div class="sems-ledger__row sems-order-info__row">
          <dt>收件人手机</dt>
          <dd class="sems-code">
            {{ order.recipientPhoneMask || '—' }}
          </dd>
        </div>
      </template>

      <div
        v-if="order.returnStationId != null"
        class="sems-ledger__row sems-order-info__row"
      >
        <dt>归还站点</dt>
        <dd>{{ returnStation || '—' }}</dd>
      </div>
      <div
        v-if="order.returnDeclaredAt"
        class="sems-ledger__row sems-order-info__row"
      >
        <dt>申报归还</dt>
        <dd class="sems-num">
          {{ formatDateTime(order.returnDeclaredAt) }}
        </dd>
      </div>
      <div
        v-if="order.finishedAt"
        class="sems-ledger__row sems-order-info__row"
      >
        <dt>完成时间</dt>
        <dd class="sems-num">
          {{ formatDateTime(order.finishedAt) }}
        </dd>
      </div>
      <div
        v-if="order.cancelledAt"
        class="sems-ledger__row sems-order-info__row"
      >
        <dt>取消时间</dt>
        <dd class="sems-num">
          {{ formatDateTime(order.cancelledAt) }}
        </dd>
      </div>
      <div
        v-if="order.lostAt"
        class="sems-ledger__row sems-order-info__row"
      >
        <dt>遗失时间</dt>
        <dd class="sems-num">
          {{ formatDateTime(order.lostAt) }}
        </dd>
      </div>
      <div
        v-if="order.lostReason"
        class="sems-ledger__row sems-order-info__row sems-order-info__row--wide"
      >
        <dt>遗失说明</dt>
        <dd>{{ order.lostReason }}</dd>
      </div>
    </dl>
  </section>
</template>

<style scoped>
.sems-order-info {
  display: flex;
  flex-direction: column;
  gap: var(--sems-space-3);
  padding: var(--sems-space-4);
  border-radius: var(--sems-radius-lg);
  min-width: 0;
}

.sems-order-info__head {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--sems-space-2);
  min-width: 0;
}

.sems-order-info__no {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
  max-width: 100%;
}

.sems-order-info__kicker {
  font-size: var(--sems-text-xs);
  line-height: var(--sems-leading-snug);
  color: var(--sems-text-secondary);
}

.sems-order-info__no :deep(.sems-code) {
  font-size: var(--sems-text-lg);
  font-weight: 600;
  letter-spacing: 0.01em;
  color: var(--sems-text-primary);
}

.sems-order-info__rows {
  gap: 10px;
  padding-top: var(--sems-space-3);
  border-top: 1px solid var(--sems-border);
}

.sems-order-info__row {
  font-size: var(--sems-text-base);
}

.sems-order-info__row dd {
  color: var(--sems-text-primary);
}

.sems-order-info__row--wide {
  align-items: flex-start;
}

.sems-order-info__row--wide dd {
  text-align: right;
}
</style>
