<script setup>
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { ElMessage } from 'element-plus'
import BatchResultTable from '@/components/BatchResultTable.vue'
import PageHeader from '@/components/PageHeader.vue'
import BatchScanPanel from '@/views/station/components/BatchScanPanel.vue'
import PendingRecycleList from '@/views/station/components/PendingRecycleList.vue'
import { confirmRecycle } from '@/api/recycle'
import { useWsEvent } from '@/utils/useWsEvent'
import { BATCH_MAX_SIZE } from '@/constants/limits'
import { notifyError, parseCodesQuery, uniqueCodes } from '@/views/station/helpers'
import { usePendingRecycles } from '@/views/station/usePendingRecycles'
import './station.css'

// PG-12 回收确认（FR-M3-06，单一入口 T06/T07/T08）：连续扫码清单 → 批量提交 → 逐袋结果。
// 工作台带 ?codes= 进入时预填清单；待回收参考列表可把袋加入清单。
const route = useRoute()
const { items: pendingItems, loading: pendingLoading, error: pendingError, load: loadPending } = usePendingRecycles()

const codes = ref([])
const remark = ref('')
const submitting = ref(false)
const result = ref(null)
const panel = ref(null)
const notice = ref('')

const remarkLength = computed(() => remark.value.length)

// 预填：格式或校验位不对的袋码只提示、不加入；超过 C-07 上限的部分截断并提示
function applyQuery() {
  if (route.query.codes == null) return
  const parsed = parseCodesQuery(route.query.codes)
  codes.value = parsed.codes
  const parts = []
  if (parsed.invalid.length) parts.push(`以下袋码格式或校验位不正确，未加入清单：${parsed.invalid.join('、')}`)
  if (parsed.truncated) parts.push(`超过 ${BATCH_MAX_SIZE} 只，仅预填前 ${BATCH_MAX_SIZE} 只`)
  notice.value = parts.join('；')
}

watch(() => route.query.codes, applyQuery, { immediate: true })

function addCode(code) {
  if (codes.value.includes(code)) return
  if (codes.value.length >= BATCH_MAX_SIZE) {
    ElMessage.warning(`清单最多 ${BATCH_MAX_SIZE} 只，请先提交或删除部分袋码`)
    return
  }
  codes.value = [...codes.value, code]
}

async function submit() {
  if (!codes.value.length || submitting.value) return
  submitting.value = true
  const note = remark.value.trim()
  try {
    const res = await confirmRecycle(
      { bagCodes: [...codes.value], ...(note ? { remark: note } : {}) },
      { silent: true },
    )
    result.value = res
    codes.value = []
    if (res.failed) ElMessage.warning(`回收完成：成功 ${res.success} 只，失败 ${res.failed} 只，失败项见下方`)
    else ElMessage.success(`回收完成：成功 ${res.success} 只`)
    await loadPending()
  } catch (err) {
    notifyError(err)
  } finally {
    submitting.value = false
    panel.value?.focus()
  }
}

// 失败袋码放回清单，便于处理后重提（NFR-USE-07）
function retainFailed(failed) {
  codes.value = uniqueCodes(failed)
  result.value = null
  panel.value?.focus()
}

useWsEvent('TODO_CHANGED', loadPending)
useWsEvent('STOCK_CHANGED', loadPending)
useWsEvent('ws:resync', loadPending)
onMounted(loadPending)
</script>

<template>
  <div class="sems-page">
    <PageHeader
      title="回收确认"
      subtitle="连续扫码形成清单，批量提交后逐袋返回结果"
    />
    <el-alert
      type="info"
      :closable="false"
      show-icon
      title="系统按袋当前状态自动判断：归还回收 / 未使用回收 / 遗失找回，站管无需选择业务类型。"
    />
    <el-alert
      v-if="notice"
      type="warning"
      :closable="false"
      show-icon
      :title="notice"
    />

    <div class="sems-station-columns">
      <div class="sems-card sems-recycle__scan">
        <h2 class="sems-station-section-title">
          扫码清单
        </h2>
        <el-input
          v-model="remark"
          class="sems-recycle__remark"
          maxlength="200"
          placeholder="备注（选填，如跨站投放说明）"
          aria-label="回收备注"
        >
          <template #suffix>
            <span class="sems-num sems-muted">{{ remarkLength }}/200</span>
          </template>
        </el-input>
        <BatchScanPanel
          ref="panel"
          v-model="codes"
          submit-label="提交回收"
          placeholder="扫码或输入回收袋码后回车"
          :submitting="submitting"
          @submit="submit"
        />
        <BatchResultTable
          v-if="result"
          :result="result"
          @retain-failed="retainFailed"
        />
      </div>

      <div class="sems-card">
        <h2 class="sems-station-section-title">
          待回收参考
        </h2>
        <PendingRecycleList
          mode="add"
          :items="pendingItems"
          :loading="pendingLoading"
          :error="pendingError"
          :added-codes="codes"
          @retry="loadPending"
          @add="addCode"
        />
      </div>
    </div>
  </div>
</template>

<style scoped>
.sems-recycle__scan {
  display: flex;
  flex-direction: column;
  gap: var(--sems-space-3);
  min-width: 0;
}

.sems-recycle__remark {
  max-width: 100%;
}
</style>
