<script setup>
import { computed, onMounted, ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import BatchResultTable from '@/components/BatchResultTable.vue'
import CodeText from '@/components/CodeText.vue'
import PageState from '@/components/PageState.vue'
import BatchScanPanel from '@/views/station/components/BatchScanPanel.vue'
import { listAllocations, receiveAllocation } from '@/api/allocation'
import { useWsEvent } from '@/utils/useWsEvent'
import { BATCH_MAX_SIZE } from '@/constants/limits'
import { awaitingReceive, notifyError, uniqueCodes } from '@/views/station/helpers'

// PG-11 页签 3：调拨核收（T15，TRANSFERRING → IDLE，袋归入本站）。
// 选择本站为目标站且在途的调拨单 → 扫码 → 逐袋核收。袋须为该单的 SHIPPED 明细（否则 4008，逐袋标明）。
const props = defineProps({
  stationId: {
    type: Number,
    required: true,
  },
})

const orders = ref([])
const loading = ref(false)
const loadError = ref('')
const selectedId = ref(null)
const codes = ref([])
const result = ref(null)
const submitting = ref(false)
const panel = ref(null)

const options = computed(() => awaitingReceive(orders.value, props.stationId))
const current = computed(() => options.value.find((order) => order.id === selectedId.value) ?? null)

function optionLabel(order) {
  return `${order.allocationNo}（计划 ${order.plannedCount}，已出库 ${order.shippedCount}，已核收 ${order.receivedCount}）`
}

async function loadOrders() {
  loading.value = true
  loadError.value = ''
  try {
    const page = await listAllocations({ pageNum: 1, pageSize: BATCH_MAX_SIZE }, { silent: true })
    orders.value = page?.records ?? []
    if (!options.value.some((order) => order.id === selectedId.value)) selectedId.value = null
  } catch (err) {
    loadError.value = err?.message || '调拨单加载失败'
  } finally {
    loading.value = false
  }
}

watch(options, (list) => {
  if (!selectedId.value && list.length === 1) selectedId.value = list[0].id
})

async function submit() {
  const order = current.value
  if (!order || !codes.value.length || submitting.value) return
  submitting.value = true
  try {
    const res = await receiveAllocation(order.id, { bagCodes: [...codes.value] }, { silent: true })
    result.value = res
    codes.value = []
    ElMessage.success(`核收完成：成功 ${res.success} 只，失败 ${res.failed} 只`)
    await loadOrders()
  } catch (err) {
    notifyError(err)
  } finally {
    submitting.value = false
    panel.value?.focus()
  }
}

function retainFailed(failed) {
  result.value = null
  panel.value?.setCodes(uniqueCodes(failed))
  panel.value?.focus()
}

useWsEvent('STOCK_CHANGED', loadOrders)
useWsEvent('ws:resync', loadOrders)
onMounted(loadOrders)
</script>

<template>
  <div class="sems-receive">
    <PageState
      :loading="loading"
      :error="loadError"
      :empty="!options.length"
      empty-text="暂无在途的调拨单。其他站点出库并指向本站的调拨单会出现在这里。"
      empty-glyph="box"
      @retry="loadOrders"
    >
      <div class="sems-receive__layout">
        <el-form
          label-position="top"
          class="sems-receive__form"
        >
          <el-form-item label="调拨单（本站为目标站、在途）">
            <el-select
              v-model="selectedId"
              class="sems-receive__select"
              placeholder="请选择调拨单"
              filterable
            >
              <el-option
                v-for="order in options"
                :key="order.id"
                :label="optionLabel(order)"
                :value="order.id"
              />
            </el-select>
          </el-form-item>
        </el-form>

        <div
          v-if="current"
          class="sems-receive__body"
        >
          <dl class="sems-ledger sems-receive__ledger">
            <div class="sems-ledger__row">
              <dt>调拨单</dt>
              <dd><CodeText :value="current.allocationNo" /></dd>
            </div>
            <div class="sems-ledger__row">
              <dt>已出库 / 计划</dt>
              <dd class="sems-num">
                {{ current.shippedCount }} / {{ current.plannedCount }}
              </dd>
            </div>
            <div class="sems-ledger__row">
              <dt>已核收</dt>
              <dd class="sems-num">
                {{ current.receivedCount }}
              </dd>
            </div>
          </dl>

          <BatchScanPanel
            ref="panel"
            v-model="codes"
            placeholder="扫码或输入核收袋码后回车"
            submit-label="提交核收"
            :submitting="submitting"
            @submit="submit"
          />

          <BatchResultTable
            v-if="result"
            :result="result"
            @retain-failed="retainFailed"
          />
        </div>
      </div>
    </PageState>
  </div>
</template>

<style scoped>
.sems-receive {
  min-width: 0;
}

.sems-receive__layout {
  display: flex;
  flex-direction: column;
  gap: var(--sems-space-4);
  min-width: 0;
}

.sems-receive__form {
  margin: 0;
}

.sems-receive__form :deep(.el-form-item) {
  margin-bottom: 0;
}

.sems-receive__select {
  width: 100%;
  max-width: 480px;
}

.sems-receive__body {
  display: flex;
  flex-direction: column;
  gap: var(--sems-space-4);
  min-width: 0;
}

.sems-receive__ledger {
  padding: var(--sems-space-4);
  border-radius: var(--sems-radius-md);
  background-color: var(--sems-bg-page);
}

@media (max-width: 767px) {
  .sems-receive__select {
    max-width: 100%;
  }
}
</style>
