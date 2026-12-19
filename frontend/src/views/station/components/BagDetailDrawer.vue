<script setup>
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import BagStatusTag from '@/components/BagStatusTag.vue'
import CodeText from '@/components/CodeText.vue'
import PageState from '@/components/PageState.vue'
import Timeline from '@/components/Timeline.vue'
import { getBag, getBagQrcode, getBagTrace } from '@/api/bag'
import { useBreakpoint } from '@/utils/useBreakpoint'
import { BAG_SPEC, enumLabel } from '@/constants/enums'
import { saveBlob } from '@/utils/download'
import { formatDateTime } from '@/utils/format'
import { notifyError } from '@/views/station/helpers'

// PG-16 袋详情抽屉：单袋二维码（blob → objectURL，关闭即 revoke）、下载二维码、流转追溯时间线（FR-M4-04/05）。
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

const emit = defineEmits(['update:modelValue'])
const { isMobile } = useBreakpoint()

const visible = computed({
  get: () => props.modelValue,
  set: (value) => emit('update:modelValue', value),
})

const detail = ref(null)
const trace = ref([])
const loading = ref(false)
const error = ref('')
const qrBlob = ref(null)
const qrUrl = ref('')

// 同一抽屉可能连续打开不同袋：用序号丢弃旧请求的结果
let seq = 0

function revokeQr() {
  if (qrUrl.value) URL.revokeObjectURL(qrUrl.value)
  qrUrl.value = ''
  qrBlob.value = null
}

async function load() {
  const code = props.bagCode
  if (!code) return
  const current = ++seq
  loading.value = true
  error.value = ''
  try {
    const [info, steps, qr] = await Promise.all([
      getBag(code, { silent: true }),
      getBagTrace(code, { silent: true }),
      getBagQrcode(code, { silent: true }),
    ])
    if (current !== seq) return
    detail.value = info
    trace.value = steps ?? []
    revokeQr()
    qrBlob.value = qr.data
    qrUrl.value = URL.createObjectURL(qr.data)
  } catch (err) {
    if (current !== seq) return
    error.value = err?.message || '袋信息加载失败'
    notifyError(err)
  } finally {
    if (current === seq) loading.value = false
  }
}

function download() {
  if (!qrBlob.value) return
  saveBlob(qrBlob.value, `${props.bagCode}.png`)
}

function onClosed() {
  seq += 1
  revokeQr()
  detail.value = null
  trace.value = []
  error.value = ''
}

watch(
  () => [props.modelValue, props.bagCode],
  ([open]) => {
    if (open) load()
  },
)

onBeforeUnmount(revokeQr)
</script>

<template>
  <el-drawer
    v-model="visible"
    :title="`袋 ${bagCode}`"
    :size="isMobile ? '100%' : '520px'"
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
        v-if="detail"
        class="sems-bag-drawer"
      >
        <div class="sems-bag-drawer__qr">
          <img
            v-if="qrUrl"
            :src="qrUrl"
            alt="袋码二维码"
            class="sems-bag-drawer__img"
            width="200"
            height="200"
          >
          <div class="sems-bag-drawer__qr-actions">
            <el-button
              type="primary"
              plain
              :disabled="!qrBlob"
              @click="download"
            >
              下载二维码
            </el-button>
            <span class="sems-muted">扫码可快速查袋</span>
          </div>
        </div>

        <section class="sems-bag-drawer__section">
          <h3 class="sems-bag-drawer__subtitle">
            袋信息
          </h3>
          <dl class="sems-bag-drawer__fields">
            <dt>袋码</dt>
            <dd><CodeText :value="detail.bagCode || bagCode" /></dd>
            <dt>规格</dt>
            <dd>{{ enumLabel(BAG_SPEC, detail.spec) || '—' }}</dd>
            <dt>状态</dt>
            <dd><BagStatusTag :status="detail.status || ''" /></dd>
            <dt>所在站点</dt>
            <dd>{{ detail.stationName || '—' }}</dd>
            <dt>复用次数</dt>
            <dd class="sems-num">
              {{ detail.useCount ?? '—' }} / {{ detail.maxUseCount ?? '—' }}
            </dd>
            <dt>批次号</dt>
            <dd><CodeText :value="detail.batchNo || ''" /></dd>
            <dt>建档时间</dt>
            <dd>{{ formatDateTime(detail.createdAt) }}</dd>
            <dt>更新时间</dt>
            <dd>{{ formatDateTime(detail.updatedAt) }}</dd>
          </dl>
        </section>

        <section class="sems-bag-drawer__section">
          <h3 class="sems-bag-drawer__subtitle">
            流转追溯
          </h3>
          <Timeline :items="trace" />
        </section>
      </div>
    </PageState>
  </el-drawer>
</template>

<style scoped>
.sems-bag-drawer {
  display: flex;
  flex-direction: column;
  gap: var(--sems-space-4);
  min-width: 0;
}

.sems-bag-drawer__qr {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--sems-space-3);
  padding: var(--sems-space-4);
  border-radius: var(--sems-radius-md);
  background-color: var(--sems-bg-page);
}

.sems-bag-drawer__img {
  display: block;
  width: 180px;
  height: 180px;
  padding: 8px;
  box-sizing: border-box;
  border: 1px solid var(--sems-border);
  border-radius: var(--sems-radius-md);
  background-color: var(--sems-bg-card);
}

.sems-bag-drawer__qr-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: center;
  gap: var(--sems-space-2);
}

.sems-bag-drawer__section {
  min-width: 0;
}

.sems-bag-drawer__fields {
  display: grid;
  grid-template-columns: 88px minmax(0, 1fr);
  gap: var(--sems-space-2) var(--sems-space-3);
  margin: 0;
  font-size: var(--sems-text-base);
}

.sems-bag-drawer__fields dt {
  color: var(--sems-text-secondary);
  font-size: var(--sems-text-sm);
  line-height: var(--sems-leading);
}

.sems-bag-drawer__fields dd {
  display: flex;
  align-items: center;
  min-width: 0;
  margin: 0;
  overflow-wrap: anywhere;
}

.sems-bag-drawer__subtitle {
  margin: 0 0 var(--sems-space-3);
  padding-bottom: var(--sems-space-2);
  border-bottom: 1px solid var(--sems-border);
  font-size: var(--sems-text-lg);
  font-weight: 600;
  color: var(--sems-text-primary);
}
</style>
