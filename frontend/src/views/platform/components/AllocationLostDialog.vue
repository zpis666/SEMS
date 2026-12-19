<script setup>
import { computed, ref, watch } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import BatchResultTable from '@/components/BatchResultTable.vue'
import CodeText from '@/components/CodeText.vue'
import PageState from '@/components/PageState.vue'
import { getAllocation, markAllocationLost } from '@/api/allocation'
import { formatDateTime } from '@/utils/format'
import { ALLOCATION_LOST_HOURS, allocationLostWait, parseBagCodeList, shippedItems } from '@/views/platform/platformRules'
import { useAsyncData } from '@/views/platform/useAsyncData'

// 确认在途遗失（PG-23、UC-P-04、T17）：从本单出库袋中勾选，或粘贴袋码清单。
// 出库未满 C-05（72 小时）的袋禁用并提示剩余小时数；提交前危险确认；结果用 BatchResultTable 逐袋展示。
const props = defineProps({
  modelValue: {
    type: Boolean,
    default: false,
  },
  // 调拨单（AllocationVO）：至少需要 id 与 allocationNo
  allocation: {
    type: Object,
    default: null,
  },
})

const emit = defineEmits(['update:modelValue', 'done'])

const detail = useAsyncData(() => getAllocation(props.allocation.id, { silent: true }))
const selected = ref([])
const pasted = ref('')
const submitting = ref(false)
const result = ref(null)
const now = ref(Date.now())

// 打开时取一次出库明细与当前时间；关闭时清空，避免下一次打开残留
watch(
  () => [props.modelValue, props.allocation?.id],
  ([open, id]) => {
    if (open && id !== undefined && id !== null) {
      now.value = Date.now()
      selected.value = []
      pasted.value = ''
      result.value = null
      detail.load()
    }
  },
)

const candidates = computed(() =>
  shippedItems(detail.data.value?.items).map((item) => ({
    bagCode: item.bagCode,
    shippedAt: item.shippedAt,
    wait: allocationLostWait(item.shippedAt, now.value),
  })),
)

const eligibleCodes = computed(() => candidates.value.filter((c) => c.wait.ready).map((c) => c.bagCode))
const notReadyCodes = computed(() => new Set(candidates.value.filter((c) => !c.wait.ready).map((c) => c.bagCode)))
const shippedCodes = computed(() => new Set(candidates.value.map((c) => c.bagCode)))

const parsed = computed(() => parseBagCodeList(pasted.value))
const pastedBlocked = computed(() => parsed.value.codes.filter((code) => notReadyCodes.value.has(code)))
const pastedUnknown = computed(() => parsed.value.codes.filter((code) => !shippedCodes.value.has(code)))

// 最终提交的袋码：勾选的可确认袋 + 粘贴中可确认的袋（未满时限的袋不提交）
const finalCodes = computed(() => {
  const set = new Set(selected.value.filter((code) => eligibleCodes.value.includes(code)))
  for (const code of parsed.value.codes) {
    if (!notReadyCodes.value.has(code)) set.add(code)
  }
  return [...set]
})

function selectAllEligible() {
  selected.value = [...eligibleCodes.value]
}

function clearSelection() {
  selected.value = []
}

async function submit() {
  if (!finalCodes.value.length || submitting.value) return
  try {
    await ElMessageBox.confirm(
      `将 ${finalCodes.value.length} 只在途袋确认为遗失，袋与明细将转为"丢失"，不再计入库存，此操作不可撤销。`,
      '确认在途遗失',
      { type: 'warning', confirmButtonText: '确认遗失', cancelButtonText: '取消', confirmButtonClass: 'el-button--danger' },
    )
  } catch {
    return
  }

  submitting.value = true
  try {
    result.value = await markAllocationLost(props.allocation.id, { bagCodes: finalCodes.value }, { silent: true })
    ElMessage[result.value.failed ? 'warning' : 'success'](
      result.value.failed ? `部分袋未确认（${result.value.failed} 只）` : '在途遗失已确认',
    )
    emit('done')
    await detail.load()
  } catch (err) {
    // 整体失败（如 4008 调拨单状态不允许）按统一中文文案提示
    ElMessage.error(err?.message || '操作失败，请稍后重试')
  } finally {
    submitting.value = false
  }
}

// 仅保留失败项：把失败袋码放回粘贴框，清空勾选，便于处理后重提
function retainFailed(codes) {
  pasted.value = codes.join('\n')
  selected.value = []
  result.value = null
}

function close() {
  emit('update:modelValue', false)
}
</script>

<template>
  <el-dialog
    :model-value="modelValue"
    title="确认在途遗失"
    width="620px"
    :close-on-click-modal="false"
    destroy-on-close
    @update:model-value="(value) => emit('update:modelValue', value)"
  >
    <div class="sems-lost-batch">
      <p class="sems-lost-batch__meta">
        调拨单 <CodeText :value="allocation?.allocationNo ?? ''" />
        · 出库满 {{ ALLOCATION_LOST_HOURS }} 小时（C-05）后可确认
      </p>

      <PageState
        :loading="detail.loading.value && !detail.data.value"
        :error="detail.error.value"
        :empty="candidates.length === 0"
        empty-text="本单没有处于在途状态的袋"
        @retry="detail.load"
      >
        <div class="sems-lost-batch__toolbar">
          <span class="sems-muted">在途袋 {{ candidates.length }} 只，可确认 {{ eligibleCodes.length }} 只</span>
          <el-button
            link
            type="primary"
            :disabled="!eligibleCodes.length"
            @click="selectAllEligible"
          >
            全选可确认
          </el-button>
          <el-button
            link
            :disabled="!selected.length"
            @click="clearSelection"
          >
            清空勾选
          </el-button>
        </div>
        <el-checkbox-group
          v-model="selected"
          class="sems-lost-batch__list"
        >
          <div
            v-for="item in candidates"
            :key="item.bagCode"
            class="sems-lost-batch__row"
          >
            <el-checkbox
              :value="item.bagCode"
              :disabled="!item.wait.ready"
              class="sems-lost-batch__check"
            >
              <CodeText :value="item.bagCode" />
            </el-checkbox>
            <span class="sems-muted sems-lost-batch__shipped">出库 {{ formatDateTime(item.shippedAt) }}</span>
            <el-tag
              v-if="!item.wait.ready"
              type="info"
              effect="light"
              size="small"
            >
              {{ item.wait.hours }} 小时后可确认
            </el-tag>
          </div>
        </el-checkbox-group>
      </PageState>

      <el-input
        v-model="pasted"
        type="textarea"
        :rows="3"
        placeholder="也可粘贴袋码清单（换行、逗号或空格分隔）"
        data-testid="lost-paste"
      />
      <div
        v-if="parsed.invalid.length"
        class="sems-lost-batch__hint is-error"
      >
        格式或校验位不正确，未提交：{{ parsed.invalid.join('、') }}
      </div>
      <div
        v-if="pastedBlocked.length"
        class="sems-lost-batch__hint is-error"
      >
        未满 {{ ALLOCATION_LOST_HOURS }} 小时，暂不能确认：{{ pastedBlocked.join('、') }}
      </div>
      <div
        v-if="pastedUnknown.length"
        class="sems-lost-batch__hint"
      >
        不在本单的在途明细中，提交后将由后端逐袋返回结果：{{ pastedUnknown.join('、') }}
      </div>

      <BatchResultTable
        v-if="result"
        :result="result"
        @retain-failed="retainFailed"
      />
    </div>

    <template #footer>
      <el-button @click="close">
        关闭
      </el-button>
      <el-button
        type="danger"
        plain
        :disabled="!finalCodes.length"
        :loading="submitting"
        @click="submit"
      >
        提交 {{ finalCodes.length }} 只
      </el-button>
    </template>
  </el-dialog>
</template>

<style scoped>
.sems-lost-batch {
  display: flex;
  flex-direction: column;
  gap: var(--sems-space-3);
  min-width: 0;
}

.sems-lost-batch__meta {
  margin: 0;
  color: var(--sems-text-regular);
}

.sems-lost-batch__toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--sems-space-2) var(--sems-space-3);
}

.sems-lost-batch__toolbar .sems-muted {
  margin-right: auto;
}

.sems-lost-batch__list {
  display: flex;
  flex-direction: column;
  gap: var(--sems-space-2);
  max-height: 240px;
  padding: var(--sems-space-3);
  overflow-y: auto;
  border: 1px solid var(--sems-border);
  border-radius: var(--sems-radius-md);
  background-color: var(--sems-bg-page);
}

.sems-lost-batch__row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--sems-space-2) var(--sems-space-3);
}

.sems-lost-batch__check {
  min-width: 0;
  height: auto;
}

.sems-lost-batch__hint {
  font-size: var(--sems-text-sm);
  color: var(--sems-text-secondary);
  word-break: break-all;
}

.sems-lost-batch__hint.is-error {
  color: var(--sems-color-danger);
}

@media (max-width: 767px) {
  .sems-lost-batch__toolbar .sems-muted {
    flex: 1 1 100%;
  }

  .sems-lost-batch__row {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    align-items: center;
    gap: var(--sems-space-1) var(--sems-space-2);
  }

  .sems-lost-batch__check {
    grid-column: 1 / -1;
  }

  .sems-lost-batch__shipped {
    font-size: var(--sems-text-xs);
  }
}
</style>
