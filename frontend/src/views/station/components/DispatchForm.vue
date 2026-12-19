<script setup>
import { computed, onMounted, ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import BatchResultTable from '@/components/BatchResultTable.vue'
import CodeText from '@/components/CodeText.vue'
import PageState from '@/components/PageState.vue'
import BatchScanPanel from '@/views/station/components/BatchScanPanel.vue'
import { dispatchAllocation, listAllocations } from '@/api/allocation'
import { useWsEvent } from '@/utils/useWsEvent'
import { ALLOCATION_STATUS, enumLabel } from '@/constants/enums'
import { BATCH_MAX_SIZE } from '@/constants/limits'
import { notifyError, openForDispatch, remainingPlan, uniqueCodes } from '@/views/station/helpers'

// PG-11 页签 2：调拨出库（T14，IDLE → TRANSFERRING）。
// 先选本站为源站且未完成出库的调拨单；扫码区标题显示"已出库 x / 计划 y"；
// 勾选"本次提交后完成出库"时 finish=true，此后不再接受出库。超出剩余计划前端先拦截（后端同样 4008）。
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
const finish = ref(false)
const result = ref(null)
const submitting = ref(false)
const panel = ref(null)

const options = computed(() => openForDispatch(orders.value, props.stationId))
const current = computed(() => options.value.find((order) => order.id === selectedId.value) ?? null)
const remain = computed(() => (current.value ? remainingPlan(current.value) : 0))
const submitLabel = computed(() => (finish.value ? '提交并完成出库' : '提交出库'))
const progressRatio = computed(() => {
  const planned = Number(current.value?.plannedCount ?? 0)
  const shipped = Number(current.value?.shippedCount ?? 0)
  if (!planned) return 0
  return Math.max(0, Math.min(1, shipped / planned))
})

function optionLabel(order) {
  return `${order.allocationNo}（计划 ${order.plannedCount}，已出库 ${order.shippedCount}）`
}

async function loadOrders() {
  loading.value = true
  loadError.value = ''
  try {
    // 后端按站点过滤（源或目标），源站判断在前端完成；单页上限 C-09
    const page = await listAllocations({ pageNum: 1, pageSize: BATCH_MAX_SIZE }, { silent: true })
    orders.value = page?.records ?? []
    if (!options.value.some((order) => order.id === selectedId.value)) selectedId.value = null
  } catch (err) {
    loadError.value = err?.message || '调拨单加载失败'
  } finally {
    loading.value = false
  }
}

// 只有一张可出库单时自动选中，减少一步操作
watch(options, (list) => {
  if (!selectedId.value && list.length === 1) selectedId.value = list[0].id
})

async function submit() {
  const order = current.value
  if (!order || submitting.value) return
  if (codes.value.length > remain.value) {
    ElMessage.warning(`本单还可出库 ${remain.value} 只，清单有 ${codes.value.length} 只，请先删除多余袋码`)
    return
  }
  const sent = codes.value.length
  const completing = finish.value
  submitting.value = true
  try {
    const res = await dispatchAllocation(
      order.id,
      { bagCodes: [...codes.value], finish: completing },
      { silent: true },
    )
    result.value = sent ? res : null
    codes.value = []
    finish.value = false
    if (sent) ElMessage.success(`出库完成：成功 ${res.success} 只，失败 ${res.failed} 只`)
    if (completing) ElMessage.success('本单已点出库完成，之后不再接受出库')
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
  <div class="sems-dispatch">
    <PageState
      :loading="loading"
      :error="loadError"
      :empty="!options.length"
      empty-text="暂无可出库的调拨单。平台创建本站为源站的调拨单后会出现在这里。"
      empty-glyph="box"
      @retry="loadOrders"
    >
      <div class="sems-dispatch__layout">
        <el-form
          label-position="top"
          class="sems-dispatch__form"
        >
          <el-form-item label="调拨单（本站为源站、未完成出库）">
            <el-select
              v-model="selectedId"
              class="sems-dispatch__select"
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
          class="sems-dispatch__body"
        >
          <div class="sems-dispatch__summary">
            <div class="sems-dispatch__summary-head">
              <span class="sems-dispatch__no">
                <span class="sems-muted">调拨单</span>
                <CodeText :value="current.allocationNo" />
              </span>
              <el-tag
                effect="light"
                size="small"
              >
                {{ enumLabel(ALLOCATION_STATUS, current.status) }}
              </el-tag>
            </div>

            <h3 class="sems-station-section-title sems-dispatch__progress-title">
              已出库 <span class="sems-num">{{ current.shippedCount }}</span> / 计划 <span class="sems-num">{{ current.plannedCount }}</span>
            </h3>
            <div
              class="sems-meter sems-dispatch__meter"
              role="progressbar"
              aria-label="调拨出库进度"
              aria-valuemin="0"
              :aria-valuemax="current.plannedCount"
              :aria-valuenow="current.shippedCount"
            >
              <span
                class="sems-meter__fill"
                :style="{ transform: `scaleX(${progressRatio})` }"
              />
            </div>
            <p class="sems-dispatch__hint sems-muted">
              本单还可出库 <strong class="sems-num">{{ remain }}</strong> 只，本次清单 <strong class="sems-num">{{ codes.length }}</strong> 只
            </p>
          </div>

          <el-checkbox
            v-model="finish"
            class="sems-dispatch__finish"
          >
            本次提交后完成出库（完成后不再接受出库）
          </el-checkbox>

          <BatchScanPanel
            ref="panel"
            v-model="codes"
            placeholder="扫码或输入出库袋码后回车"
            :submit-label="submitLabel"
            :submitting="submitting"
            :allow-empty="finish"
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
.sems-dispatch {
  min-width: 0;
}

.sems-dispatch__layout {
  display: flex;
  flex-direction: column;
  gap: var(--sems-space-4);
  min-width: 0;
}

.sems-dispatch__form {
  margin: 0;
}

.sems-dispatch__form :deep(.el-form-item) {
  margin-bottom: 0;
}

.sems-dispatch__select {
  width: 100%;
  max-width: 480px;
}

.sems-dispatch__body {
  display: flex;
  flex-direction: column;
  gap: var(--sems-space-4);
  min-width: 0;
}

.sems-dispatch__summary {
  display: flex;
  flex-direction: column;
  gap: var(--sems-space-2);
  padding: var(--sems-space-4);
  border-radius: var(--sems-radius-md);
  background-color: var(--sems-bg-page);
  min-width: 0;
}

.sems-dispatch__summary-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--sems-space-2);
}

.sems-dispatch__no {
  display: inline-flex;
  align-items: center;
  gap: var(--sems-space-2);
  min-width: 0;
}

.sems-dispatch__progress-title {
  margin: 0;
  font-size: var(--sems-text-lg);
}

.sems-dispatch__hint {
  margin: 0;
}

.sems-dispatch__finish {
  height: auto;
  align-self: flex-start;
  white-space: normal;
}

@media (max-width: 767px) {
  .sems-dispatch__select {
    max-width: 100%;
  }
}
</style>
