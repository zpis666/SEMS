<script setup>
import { ref } from 'vue'
import { ElMessage } from 'element-plus'
import BatchResultTable from '@/components/BatchResultTable.vue'
import BatchScanPanel from '@/views/station/components/BatchScanPanel.vue'
import { stockInBags } from '@/api/bag'
import { notifyError } from '@/views/station/helpers'

// PG-11 页签 1：新袋入库（T01，PENDING_IN → IDLE）。扫码清单 → 批量提交 → 逐袋结果；
// "仅保留失败项"把失败袋码放回清单，便于处理后重提（NFR-USE-07）。
const codes = ref([])
const result = ref(null)
const submitting = ref(false)
const panel = ref(null)

async function submit() {
  if (!codes.value.length || submitting.value) return
  submitting.value = true
  try {
    const res = await stockInBags({ bagCodes: [...codes.value] }, { silent: true })
    result.value = res
    codes.value = []
    ElMessage.success(`入库完成：成功 ${res.success} 只，失败 ${res.failed} 只`)
  } catch (err) {
    notifyError(err)
  } finally {
    submitting.value = false
    panel.value?.focus()
  }
}

// BatchResultTable 随事件给出失败袋码（已去重），经 ScanInput.setCodes 放回清单后收起旧结果
function retainFailed(failed) {
  result.value = null
  panel.value?.setCodes(failed)
  panel.value?.focus()
}
</script>

<template>
  <div class="sems-stock-in">
    <div class="sems-card__head">
      <div>
        <h2 class="sems-card__title">
          新袋入库
        </h2>
        <p class="sems-card__sub">
          平台建档后的袋（待入库）逐只扫码，提交后转为空闲并计入本站可用库存。
        </p>
      </div>
    </div>

    <BatchScanPanel
      ref="panel"
      v-model="codes"
      placeholder="扫码或输入待入库袋码后回车"
      submit-label="提交入库"
      :submitting="submitting"
      @submit="submit"
    />

    <BatchResultTable
      v-if="result"
      :result="result"
      @retain-failed="retainFailed"
    />
  </div>
</template>

<style scoped>
.sems-stock-in {
  display: flex;
  flex-direction: column;
  gap: var(--sems-space-4);
  min-width: 0;
}
</style>
