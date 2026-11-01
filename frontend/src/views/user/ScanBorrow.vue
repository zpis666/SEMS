<script setup>
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { Loading } from '@element-plus/icons-vue'
import CameraScanner from '@/components/CameraScanner.vue'
import CodeText from '@/components/CodeText.vue'
import ResultCard from '@/components/ResultCard.vue'
import { getBag } from '@/api/bag'
import { borrowBag } from '@/api/order'
import { useWsEvent } from '@/utils/useWsEvent'
import { BAG_STATUS } from '@/constants/status'
import { FALLBACK_TEXT, NETWORK_CODE } from '@/constants/errors'
import { ORDER_TYPE, enumLabel } from '@/constants/enums'
import { isValidBagCode, normalizeBagCode } from '@/utils/bagCode'
import { newClientRequestId } from '@/utils/requestId'
import BagInfoCard from './components/BagInfoCard.vue'
import PurposePicker from './components/PurposePicker.vue'

// PG-06 扫码取袋（FR-M2-02、FR-M2-03、FR-M4-02；SDS 10.6.1 图 10-2）。
// 页面阶段只用一个枚举 phase：scan → confirm → submitting → result / error，不用散落的布尔变量。
// /m/scan 与 /m/bag/:bagCode（二维码落地页）共用本组件：落地页直接查袋，跳过 scan。
const route = useRoute()
const router = useRouter()

// 取景框下方的说明（单码取袋，不是批量清单）
const CAMERA_HINT = '将袋身二维码对准取景框，识别后自动查袋。'
// 完整袋码长度 SJB-L-2609-00001-X = 18 位（基线 10.1）
const BAG_CODE_LENGTH = 18

const phase = ref('scan')
const scanHint = ref('')
const bag = ref(null)
const orderType = ref('')
// 确认阶段的提示（如网络超时可重试），不改变阶段
const notice = ref('')
// 错误阶段的标题与原因（中文，来自 errorText）
const errorTitle = ref('')
const errorMessage = ref('')
// 连续确认的幂等键：确认时生成一次，超时重试复用，成功或重新扫码才清空（UI-05、基线 8）
const pending = ref(null)
const createdOrder = ref(null)

// 查袋请求序号：丢弃旧的查袋结果（用户连续扫不同袋码时）
let lookupSeq = 0

const canConfirm = computed(
  () => phase.value === 'confirm' && !!bag.value && bag.value.borrowable === true && !!orderType.value,
)

// 不可取原因（BagDetailVO 无原因字段，由状态与可取标记推导）
const blockReason = computed(() => {
  const current = bag.value
  if (!current || current.borrowable) return ''
  if (current.status !== 'IDLE') {
    return `该袋当前为「${BAG_STATUS[current.status]?.label ?? current.status}」，暂不可取用`
  }
  return '所属站点已停用，暂不能取袋'
})

function showError(title, message) {
  errorTitle.value = title
  errorMessage.value = message
  phase.value = 'error'
}

// 清空本次取袋的界面状态；pending（幂等键）只在成功或重新扫码时清空
function resetToScan() {
  lookupSeq += 1
  bag.value = null
  orderType.value = ''
  notice.value = ''
  scanHint.value = ''
  errorTitle.value = ''
  errorMessage.value = ''
  createdOrder.value = null
  pending.value = null
  phase.value = 'scan'
}

// 查袋（GET /bags/{bagCode}）：先进入 confirm 显示骨架屏，成功后填充袋信息，失败进入 error
async function lookup(code) {
  const current = ++lookupSeq
  bag.value = null
  orderType.value = ''
  notice.value = ''
  createdOrder.value = null
  phase.value = 'confirm'
  try {
    const detail = await getBag(code, { silent: true })
    if (current !== lookupSeq) return
    bag.value = detail
  } catch (err) {
    if (current !== lookupSeq) return
    showError('查不到这只袋子', err?.message || FALLBACK_TEXT)
  }
}

// 摄像头解出的文本：规范化后做格式与校验位检查，失败即时提示且不发请求
function onDetected(raw) {
  const code = normalizeBagCode(raw)
  if (!isValidBagCode(code)) {
    scanHint.value = '这不是有效的袋码（格式或校验位不正确），请重新扫码或核对后输入'
    return
  }
  scanHint.value = ''
  lookup(code)
}

// 手输框：输入满一只袋码长度（SJB-{规格}-{yyMM}-{5位流水}-{校验位}，基线 10.1）后即时校验，
// 未满长度时不提示，避免输入中途误报；回车或点击"查袋"时再做完整判断
const manualInput = ref('')
const manualHint = computed(() => {
  const code = normalizeBagCode(manualInput.value)
  if (code.length < BAG_CODE_LENGTH) return ''
  return isValidBagCode(code) ? '' : '袋码格式或校验位不正确，请核对后重新输入'
})
const hintText = computed(() => manualHint.value || scanHint.value)

watch(manualInput, () => {
  scanHint.value = ''
})

function submitManual() {
  const code = normalizeBagCode(manualInput.value)
  if (!code) return
  if (!isValidBagCode(code)) {
    scanHint.value = code.length < BAG_CODE_LENGTH ? '袋码不完整，请输入完整的袋码' : '袋码格式或校验位不正确，请核对后重新输入'
    return
  }
  scanHint.value = ''
  manualInput.value = ''
  lookup(code)
}

function onManualKey(event) {
  // 输入法组字期间的回车不提交
  if (event.key === 'Enter' && !event.isComposing) {
    event.preventDefault()
    submitManual()
  }
}

// 二维码落地页：路由参数同样先校验
function enterRoute(raw) {
  const code = normalizeBagCode(String(raw ?? ''))
  if (!isValidBagCode(code)) {
    showError('袋码无效', '袋码格式或校验位不正确，请重新扫码')
    return
  }
  lookup(code)
}

// 重新扫码：回到 scan；若在落地页则跳到 /m/scan（watch 会再次收敛到 scan）
function onRescan() {
  resetToScan()
  if (route.params.bagCode) router.replace({ path: '/m/scan' })
}

async function confirmBorrow() {
  if (!canConfirm.value) return
  const bagCode = bag.value.bagCode
  const type = orderType.value
  // 同一袋、同一用途的重试复用幂等键；换袋或换用途视为新请求
  if (!pending.value || pending.value.bagCode !== bagCode || pending.value.orderType !== type) {
    pending.value = { bagCode, orderType: type, clientRequestId: newClientRequestId() }
  }
  const clientRequestId = pending.value.clientRequestId
  phase.value = 'submitting'
  notice.value = ''
  try {
    const order = await borrowBag({ bagCode, orderType: type, clientRequestId }, { silent: true })
    // 应答缺少订单号：无法确认订单是否已落库，不继续展示成功
    if (!order || typeof order.orderNo !== 'string' || !order.orderNo) {
      showError('取袋结果未确认', '服务器返回的信息不完整。请到「订单」确认是否已取袋，再决定是否重新扫码。')
      return
    }
    createdOrder.value = order
    pending.value = null
    phase.value = 'result'
  } catch (err) {
    // 无响应（超时、断网）：回到确认页保留幂等键，用户可重试
    if (err?.code === NETWORK_CODE) {
      phase.value = 'confirm'
      notice.value = '网络超时，可重试'
      return
    }
    showError('取袋未成功', err?.message || FALLBACK_TEXT)
  }
}

function goDetail() {
  router.push({ path: `/m/orders/${createdOrder.value.orderNo}` })
}

function goHome() {
  router.push({ path: '/m/home' })
}

// 确认阶段的袋状态可能已变化（例如被他人取走）：WS 重连后刷新一次袋信息
async function refreshBag() {
  if (phase.value !== 'confirm' || !bag.value) return
  try {
    bag.value = await getBag(bag.value.bagCode, { silent: true })
  } catch {
    // 刷新失败保留原信息，确认时由后端做最终校验
  }
}

watch(
  () => route.params.bagCode,
  (code) => {
    if (code) enterRoute(code)
    else resetToScan()
  },
)

useWsEvent('ws:resync', refreshBag)

onMounted(() => {
  if (route.params.bagCode) enterRoute(route.params.bagCode)
})
</script>

<template>
  <div class="sems-scan-page">
    <section
      v-if="phase === 'scan'"
      class="sems-scan"
    >
      <CameraScanner
        mode="inline"
        :show-manual="false"
        :hint="CAMERA_HINT"
        @detected="onDetected"
      />
      <div class="sems-scan__manual">
        <el-input
          v-model="manualInput"
          class="sems-scan__input"
          placeholder="无法扫码时，手动输入袋码"
          aria-label="手动输入袋码"
          autocomplete="off"
          autocapitalize="characters"
          spellcheck="false"
          clearable
          @keydown="onManualKey"
        />
        <el-button
          type="primary"
          :disabled="!manualInput.trim()"
          @click="submitManual"
        >
          查袋
        </el-button>
      </div>
      <p
        v-if="hintText"
        class="sems-scan__hint"
        role="alert"
      >
        {{ hintText }}
      </p>
    </section>

    <section
      v-else-if="phase === 'confirm'"
      class="sems-confirm"
    >
      <p
        v-if="notice"
        class="sems-confirm__notice"
        role="alert"
      >
        {{ notice }}
      </p>

      <template v-if="bag">
        <BagInfoCard :bag="bag" />
        <PurposePicker
          v-model="orderType"
          :disabled="!bag.borrowable"
        />
      </template>
      <div
        v-else
        class="sems-card"
      >
        <el-skeleton
          :rows="4"
          animated
        />
      </div>

      <p
        v-if="blockReason"
        class="sems-confirm__block"
        role="status"
      >
        {{ blockReason }}
      </p>
      <p
        v-else-if="bag && !orderType"
        class="sems-muted"
      >
        请先选择取件或寄件用途
      </p>

      <el-button
        type="primary"
        class="sems-confirm__submit"
        :disabled="!canConfirm"
        @click="confirmBorrow"
      >
        确认取袋
      </el-button>
      <el-button
        text
        class="sems-confirm__rescan"
        @click="onRescan"
      >
        重新扫码
      </el-button>
    </section>

    <section
      v-else-if="phase === 'submitting'"
      class="sems-card sems-submitting"
      role="status"
    >
      <el-icon
        :size="36"
        class="is-loading sems-submitting__icon"
      >
        <Loading />
      </el-icon>
      <p class="sems-submitting__text">
        正在提交，请稍候…
      </p>
    </section>

    <section
      v-else-if="phase === 'result' && createdOrder"
      class="sems-result"
    >
      <ResultCard
        type="success"
        title="取袋成功"
        description="请在使用前完成启用登记"
      >
        <dl class="sems-result__order">
          <div class="sems-result__row">
            <dt>订单号</dt>
            <dd>
              <CodeText
                :value="createdOrder.orderNo"
                copyable
              />
            </dd>
          </div>
          <div class="sems-result__row">
            <dt>袋码</dt>
            <dd>
              <CodeText :value="createdOrder.bagCode || ''" />
            </dd>
          </div>
          <div class="sems-result__row">
            <dt>用途</dt>
            <dd>{{ enumLabel(ORDER_TYPE, createdOrder.orderType) }}</dd>
          </div>
        </dl>
        <template #actions>
          <el-button
            type="primary"
            @click="goDetail"
          >
            去启用登记
          </el-button>
          <el-button @click="goHome">
            返回首页
          </el-button>
        </template>
      </ResultCard>
    </section>

    <section
      v-else-if="phase === 'error'"
      class="sems-result"
    >
      <ResultCard
        type="error"
        :title="errorTitle"
        :description="errorMessage"
      >
        <template #actions>
          <el-button
            type="primary"
            @click="onRescan"
          >
            重新扫码
          </el-button>
          <el-button @click="goHome">
            返回首页
          </el-button>
        </template>
      </ResultCard>
    </section>
  </div>
</template>

<style scoped>
.sems-scan-page {
  display: flex;
  flex-direction: column;
  gap: var(--sems-space-3);
  min-width: 0;
}

.sems-scan,
.sems-confirm,
.sems-result {
  display: flex;
  flex-direction: column;
  gap: var(--sems-space-3);
  min-width: 0;
}

.sems-scan > p,
.sems-confirm > p {
  margin: 0;
}

.sems-scan__hint,
.sems-confirm__notice,
.sems-confirm__block {
  margin: 0;
  padding: var(--sems-space-2) var(--sems-space-3);
  border-radius: var(--sems-radius-sm);
  font-size: 13px;
}

.sems-scan__hint,
.sems-confirm__block {
  background-color: var(--sems-color-danger-soft);
  color: var(--sems-color-danger);
}

.sems-confirm__notice {
  background-color: var(--sems-color-warning-soft);
  color: var(--sems-color-warning);
}

/* 底部通栏主按钮：44px 高，触控友好（视觉规范第 4 节） */
.sems-confirm__submit {
  width: 100%;
  height: 44px;
  margin-top: var(--sems-space-2);
}

.sems-confirm__rescan {
  align-self: center;
  min-height: 44px;
}

.sems-submitting {
  align-items: center;
  gap: var(--sems-space-3);
  padding: var(--sems-space-6) var(--sems-space-4);
  text-align: center;
}

.sems-submitting__icon {
  color: var(--sems-color-primary);
}

.sems-submitting__text {
  margin: 0;
  color: var(--sems-text-regular);
}

/* 手输袋码行：输入框占满剩余宽度，查袋按钮 44px 高，与取景框同宽 */
.sems-scan__manual {
  display: flex;
  align-items: center;
  gap: var(--sems-space-2);
  min-width: 0;
}

.sems-scan__input {
  flex: 1;
  min-width: 0;
}

.sems-scan__manual :deep(.el-input__wrapper) {
  min-height: 44px;
}

.sems-scan__manual .el-button {
  height: 44px;
  flex-shrink: 0;
}

/* 结果卡内的订单明细（ResultCard 默认插槽） */
.sems-result__order {
  display: flex;
  flex-direction: column;
  gap: var(--sems-space-2);
  width: 100%;
  max-width: 320px;
  margin: 0;
  text-align: left;
}

.sems-result__row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--sems-space-3);
  min-width: 0;
}

.sems-result__row dt {
  flex-shrink: 0;
  color: var(--sems-text-secondary);
}

.sems-result__row dd {
  margin: 0;
  min-width: 0;
  text-align: right;
}
</style>
