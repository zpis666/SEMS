<script setup>
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import { Camera, Delete } from '@element-plus/icons-vue'
import CameraScanner from '@/components/CameraScanner.vue'
import CodeText from '@/components/CodeText.vue'
import { useGsap } from '@/utils/useGsap'
import { gsap } from '@/utils/gsap'
import { shake } from '@/utils/motion'
import { BATCH_MAX_SIZE } from '@/constants/limits'
import { isValidBagCode, normalizeBagCode } from '@/utils/bagCode'

// 连续扫码清单（UI-07、SDS 10.6.2）：扫码枪"输入 + 回车"与手输共用一个输入框，摄像头作为补充。
// 每条先 normalizeBagCode + isValidBagCode；校验失败、重复、超过 max（C-07）即时提示且不加入。
// v-model 为袋码数组；#row 插槽为每行追加内容（如消毒页的合格/不合格切换）。
const props = defineProps({
  modelValue: {
    type: Array,
    default: () => [],
  },
  max: {
    type: Number,
    default: BATCH_MAX_SIZE,
  },
  placeholder: {
    type: String,
    default: '扫码或输入袋码后回车',
  },
  allowCamera: {
    type: Boolean,
    default: true,
  },
  disabled: {
    type: Boolean,
    default: false,
  },
})

const emit = defineEmits(['update:modelValue'])

const inputRef = ref(null)
const root = ref(null)
const draft = ref('')
// 最近一次提示：error（校验失败/上限）、warning（重复）、'' 无提示
const hint = ref({ type: '', text: '' })
const cameraVisible = ref(false)

const codes = computed(() => props.modelValue ?? [])
const count = computed(() => codes.value.length)

function setHint(type, text) {
  hint.value = { type, text }
}

const { runOr } = useGsap(root)

// 被拒绝的输入：输入框左右抖动 0.4 秒，同时提示条出现。动效关闭时只出提示。
function reject(type, text) {
  setHint(type, text)
  runOr(
    () => {
      const input = root.value?.querySelector('.sems-scan-input__input')
      const bar = root.value?.querySelector('.sems-scan-input__hint')
      if (input) shake(input)
      if (bar) gsap.from(bar, { y: -6, autoAlpha: 0, duration: 0.3, ease: 'sems-out', clearProps: 'transform,opacity,visibility' })
    },
    () => {},
  )
}

function add(raw) {
  const code = normalizeBagCode(raw)
  if (!code) return false
  if (!isValidBagCode(code)) {
    reject('error', `袋码 ${code} 格式或校验位不正确，未加入清单`)
    return false
  }
  if (codes.value.includes(code)) {
    reject('warning', `袋码 ${code} 已在清单中，未重复加入`)
    return false
  }
  if (codes.value.length >= props.max) {
    reject('error', `清单最多 ${props.max} 只，请先提交或删除部分袋码`)
    return false
  }
  emit('update:modelValue', [...codes.value, code])
  setHint('', '')
  return true
}

function onKeydown(event) {
  // 输入法组字期间的回车不是扫码结束
  if (event.key !== 'Enter' || event.isComposing) return
  event.preventDefault()
  const raw = draft.value
  draft.value = ''
  add(raw)
  focus()
}

function onDetected(code) {
  add(code)
}

function remove(index) {
  const next = codes.value.filter((_, i) => i !== index)
  emit('update:modelValue', next)
  setHint('', '')
}

function clear() {
  emit('update:modelValue', [])
  setHint('', '')
}

function focus() {
  inputRef.value?.focus()
}

// 批量结果"仅保留失败项"等场景：整体替换清单（去重并截断到上限）
function setCodes(list) {
  const unique = [...new Set(list ?? [])].slice(0, props.max)
  emit('update:modelValue', unique)
  setHint('', '')
}

// 新扫入的条目从上方落入；整批替换（仅保留失败项）时全部重播
let shown = new Set()

watch(
  codes,
  (next) => {
    const previous = shown
    shown = new Set(next)
    const fresh = next.filter((code) => !previous.has(code))
    if (!fresh.length) return
    runOr(
      () => {
        const items = root.value?.querySelectorAll('.sems-scan-list__item')
        if (!items) return
        const nodes = Array.from(items).filter((node) => fresh.includes(node.dataset.code))
        if (nodes.length) gsap.from(nodes, { y: -10, autoAlpha: 0, duration: 0.45, ease: 'sems-out', clearProps: 'transform,opacity,visibility' })
      },
      () => {},
    )
  },
  { flush: 'post' },
)

onMounted(() => {
  nextTick(focus)
})

defineExpose({ focus, setCodes })
</script>

<template>
  <div
    ref="root"
    class="sems-scan-input"
  >
    <div class="sems-scan-input__bar">
      <el-input
        ref="inputRef"
        v-model="draft"
        class="sems-scan-input__input"
        :placeholder="placeholder"
        :disabled="disabled"
        clearable
        aria-label="袋码输入"
        autocomplete="off"
        @keydown="onKeydown"
      />
      <el-button
        v-if="allowCamera"
        :icon="Camera"
        :disabled="disabled"
        @click="cameraVisible = true"
      >
        摄像头
      </el-button>
    </div>

    <p class="sems-scan-input__meta sems-muted">
      已扫 <span class="sems-num">{{ count }}</span> / {{ max }} 只（回车加入，校验位不对的袋码不会加入）
    </p>

    <p
      v-if="hint.text"
      class="sems-scan-input__hint"
      :class="hint.type ? `is-${hint.type}` : ''"
      role="status"
    >
      {{ hint.text }}
    </p>

    <ol
      v-if="count"
      class="sems-scan-list"
    >
      <li
        v-for="(code, index) in codes"
        :key="code"
        class="sems-scan-list__item"
        :data-code="code"
        data-testid="scan-item"
      >
        <span class="sems-scan-list__index sems-num">{{ index + 1 }}</span>
        <CodeText
          :value="code"
          class="sems-scan-list__code"
        />
        <div class="sems-scan-list__extra">
          <slot
            name="row"
            :code="code"
            :index="index"
          />
        </div>
        <el-button
          link
          type="danger"
          :icon="Delete"
          :disabled="disabled"
          :aria-label="`删除袋码 ${code}`"
          @click="remove(index)"
        >
          删除
        </el-button>
      </li>
    </ol>
    <div
      v-else
      class="sems-scan-list__empty sems-muted"
    >
      清单为空，扫描或输入的袋码会显示在这里
    </div>

    <div
      v-if="count"
      class="sems-scan-input__footer"
    >
      <el-button
        text
        :disabled="disabled"
        @click="clear"
      >
        清空
      </el-button>
    </div>

    <CameraScanner
      v-if="allowCamera"
      v-model="cameraVisible"
      mode="dialog"
      @detected="onDetected"
    />
  </div>
</template>

<style scoped>
.sems-scan-input {
  display: flex;
  flex-direction: column;
  gap: var(--sems-space-2);
  min-width: 0;
}

.sems-scan-input__bar {
  display: flex;
  align-items: center;
  gap: var(--sems-space-2);
  min-width: 0;
}

.sems-scan-input__input {
  flex: 1;
  min-width: 0;
}

.sems-scan-input__meta {
  margin: 0;
}

.sems-scan-input__hint {
  margin: 0;
  padding: var(--sems-space-2) var(--sems-space-3);
  border-radius: var(--sems-radius-sm);
  font-size: var(--sems-text-sm);
  background-color: var(--sems-color-primary-soft);
  color: var(--sems-text-regular);
}

.sems-scan-input__hint.is-error {
  background-color: var(--sems-color-danger-soft);
  color: var(--sems-color-danger);
}

.sems-scan-input__hint.is-warning {
  background-color: var(--sems-color-warning-soft);
  color: var(--sems-color-warning);
}

.sems-scan-input__footer {
  display: flex;
  justify-content: flex-end;
}

.sems-scan-list {
  display: flex;
  flex-direction: column;
  gap: var(--sems-space-1);
  margin: 0;
  padding: 0;
  max-height: 360px;
  overflow-y: auto;
  list-style: none;
}

.sems-scan-list__item {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--sems-space-2) var(--sems-space-3);
  min-height: 40px;
  padding: var(--sems-space-1) var(--sems-space-3);
  border-radius: var(--sems-radius-sm);
  border-bottom: 1px solid var(--sems-border);
  min-width: 0;
  transition: background-color var(--sems-dur-fast) var(--sems-ease-control);
}

.sems-scan-list__item:hover {
  background-color: var(--sems-bg-tint);
}

.sems-scan-list__index {
  flex-shrink: 0;
  min-width: 28px;
  color: var(--sems-text-secondary);
}

.sems-scan-list__code {
  flex: 1;
  min-width: 0;
}

.sems-scan-list__extra {
  display: flex;
  align-items: center;
  flex-shrink: 0;
}

.sems-scan-list__empty {
  padding: var(--sems-space-5) 0;
  text-align: center;
}
</style>
