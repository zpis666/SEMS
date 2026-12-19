<script setup>
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import BagStatusTag from '@/components/BagStatusTag.vue'
import CodeText from '@/components/CodeText.vue'
import PageState from '@/components/PageState.vue'
import Timeline from '@/components/Timeline.vue'
import { getBag, getBagQrcode, getBagTrace } from '@/api/bag'
import { BAG_SPEC, enumLabel } from '@/constants/enums'
import { useBreakpoint } from '@/utils/useBreakpoint'
import { formatDateTime } from '@/utils/format'
import { saveBlob } from '@/utils/download'
import { useAsyncData } from '@/views/platform/useAsyncData'

// 袋详情抽屉（PG-21，FR-M4-04、FR-M4-05）：基本信息、单袋二维码（PNG，可下载）、流转追溯时间线。
// 二维码以对象 URL 展示，关闭或切换袋时释放，避免残留。
const props = defineProps({
  modelValue: {
    type: Boolean,
    default: false,
  },
  bagCode: {
    type: String,
    default: '',
  },
})

defineEmits(['update:modelValue'])

const { isMobile } = useBreakpoint()
const detail = useAsyncData(() => getBag(props.bagCode, { silent: true }))
const trace = useAsyncData(() => getBagTrace(props.bagCode, { silent: true }), [])

const qrUrl = ref('')
const qrBlob = ref(null)
const qrLoading = ref(false)
const qrError = ref('')

const traceItems = computed(() => trace.data.value ?? [])
const useText = computed(() => {
  const d = detail.data.value
  if (!d) return '—'
  return `${d.useCount ?? 0} / ${d.maxUseCount ?? '—'}`
})

function revokeQr() {
  if (qrUrl.value) URL.revokeObjectURL(qrUrl.value)
  qrUrl.value = ''
  qrBlob.value = null
}

async function loadQr() {
  revokeQr()
  qrError.value = ''
  qrLoading.value = true
  try {
    const res = await getBagQrcode(props.bagCode, { silent: true })
    qrBlob.value = res.data
    qrUrl.value = URL.createObjectURL(res.data)
  } catch (err) {
    qrError.value = err?.message || '二维码加载失败'
  } finally {
    qrLoading.value = false
  }
}

function loadAll() {
  detail.load()
  trace.load()
  loadQr()
}

function downloadQr() {
  if (!qrBlob.value) return
  saveBlob(qrBlob.value, `${props.bagCode}.png`)
  ElMessage.success('二维码已开始下载')
}

watch(
  () => [props.modelValue, props.bagCode],
  ([open, code]) => {
    if (open && code) {
      loadAll()
    } else if (!open) {
      revokeQr()
    }
  },
)

onBeforeUnmount(revokeQr)
</script>

<template>
  <el-drawer
    :model-value="modelValue"
    title="袋详情"
    :size="isMobile ? '100%' : '520px'"
    @update:model-value="(value) => $emit('update:modelValue', value)"
  >
    <div class="sems-bag-detail">
      <section class="sems-bag-detail__section">
        <h3 class="sems-bag-detail__title">
          基本信息
        </h3>
        <PageState
          :loading="detail.loading.value && !detail.data.value"
          :error="detail.error.value"
          :empty="false"
          @retry="detail.load"
        >
          <dl
            v-if="detail.data.value"
            class="sems-ledger"
          >
            <div class="sems-ledger__row">
              <dt>袋码</dt>
              <dd><CodeText :value="detail.data.value.bagCode" /></dd>
            </div>
            <div class="sems-ledger__row">
              <dt>规格</dt>
              <dd>{{ enumLabel(BAG_SPEC, detail.data.value.spec) }}</dd>
            </div>
            <div class="sems-ledger__row">
              <dt>状态</dt>
              <dd><BagStatusTag :status="detail.data.value.status" /></dd>
            </div>
            <div class="sems-ledger__row">
              <dt>所属站点</dt>
              <dd>{{ detail.data.value.stationName || '—' }}</dd>
            </div>
            <div class="sems-ledger__row">
              <dt>复用次数</dt>
              <dd class="sems-num">
                {{ useText }}
              </dd>
            </div>
            <div class="sems-ledger__row">
              <dt>批次号</dt>
              <dd><CodeText :value="detail.data.value.batchNo || ''" /></dd>
            </div>
            <div class="sems-ledger__row">
              <dt>建档时间</dt>
              <dd>{{ formatDateTime(detail.data.value.createdAt) }}</dd>
            </div>
          </dl>
        </PageState>
      </section>

      <section class="sems-bag-detail__section">
        <div class="sems-bag-detail__head">
          <h3 class="sems-bag-detail__title">
            二维码
          </h3>
          <el-button
            :disabled="!qrBlob"
            @click="downloadQr"
          >
            下载 PNG
          </el-button>
        </div>
        <div
          v-loading="qrLoading"
          class="sems-qr"
        >
          <img
            v-if="qrUrl"
            :src="qrUrl"
            :alt="`袋码 ${bagCode} 二维码`"
            class="sems-qr__img"
            data-testid="bag-qrcode"
          >
          <p
            v-else-if="qrError"
            class="sems-qr__error"
          >
            {{ qrError }}
          </p>
        </div>
        <div
          v-if="qrError"
          class="sems-bag-detail__retry"
        >
          <el-button
            link
            type="primary"
            @click="loadQr"
          >
            重试加载二维码
          </el-button>
        </div>
      </section>

      <section class="sems-bag-detail__section">
        <h3 class="sems-bag-detail__title">
          流转追溯
        </h3>
        <PageState
          :loading="trace.loading.value && !trace.data.value"
          :error="trace.error.value"
          :empty="false"
          @retry="trace.load"
        >
          <Timeline :items="traceItems" />
        </PageState>
      </section>
    </div>
  </el-drawer>
</template>

<style scoped>
.sems-bag-detail {
  display: flex;
  flex-direction: column;
  gap: var(--sems-space-5);
}

.sems-bag-detail__section {
  min-width: 0;
}

.sems-bag-detail__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--sems-space-2);
}

.sems-bag-detail__title {
  margin: 0 0 var(--sems-space-3);
  font-size: 16px;
  font-weight: 600;
  color: var(--sems-text-primary);
}

.sems-bag-detail__head .sems-bag-detail__title {
  margin-bottom: 0;
}

.sems-qr {
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 200px;
  border: 1px solid var(--sems-border);
  border-radius: var(--sems-radius-md);
  background-color: var(--sems-bg-card);
}

.sems-qr__img {
  width: 200px;
  height: 200px;
}

.sems-qr__error {
  margin: 0;
  color: var(--sems-color-danger);
}

.sems-bag-detail__retry {
  margin-top: var(--sems-space-2);
}
</style>
