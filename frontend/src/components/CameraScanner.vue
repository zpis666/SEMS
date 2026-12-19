<script setup>
import { onMounted, ref } from 'vue'
import { ElDialog } from 'element-plus'
import { useScanner } from '@/utils/useScanner'

// 摄像头扫码（NFR-USE-03、SDS 10.6.2）：BarcodeDetector → jsQR 降级，失败时给出原因并提供手动输入。
// mode="dialog"：对话框（v-model 控制显隐，打开时开始扫描，关闭即释放摄像头）；
// mode="inline"：内嵌在页面中，挂载时开始扫描。解出袋码时 emit('detected', rawText)，由调用方校验。
const props = defineProps({
  modelValue: {
    type: Boolean,
    default: false,
  },
  mode: {
    type: String,
    default: 'dialog',
    validator: (v) => ['dialog', 'inline'].includes(v),
  },
  title: {
    type: String,
    default: '摄像头扫码',
  },
  // 底部说明文案；取袋页等单码场景可改写
  hint: {
    type: String,
    default: '将袋上的二维码对准取景框，识别后自动加入清单。',
  },
  // 页面自带手输框（需要即时校验）时可隐藏内置手输
  showManual: {
    type: Boolean,
    default: true,
  },
})

const emit = defineEmits(['update:modelValue', 'detected'])

const videoRef = ref(null)
const manual = ref('')

const { running, error, start, stop } = useScanner({
  onDetected: (code) => emit('detected', code),
})

const isDialog = () => props.mode === 'dialog'

function open() {
  start(videoRef.value)
}

function onDialogVisible(value) {
  emit('update:modelValue', value)
}

function submitManual() {
  const text = manual.value.trim()
  if (!text) return
  emit('detected', text)
  manual.value = ''
}

function onManualKey(event) {
  if (event.key === 'Enter' && !event.isComposing) {
    event.preventDefault()
    submitManual()
  }
}

// 内嵌模式直接开始；对话框模式由 opened 事件触发
onMounted(() => {
  if (!isDialog()) open()
})
</script>

<template>
  <component
    :is="isDialog() ? ElDialog : 'div'"
    v-bind="isDialog() ? { modelValue: props.modelValue, title, width: '480px', appendToBody: true, destroyOnClose: false } : {}"
    class="sems-camera-host"
    @update:model-value="onDialogVisible"
    @opened="open"
    @closed="stop"
  >
    <div class="sems-camera">
      <div class="sems-camera__viewport">
        <video
          ref="videoRef"
          class="sems-camera__video"
          autoplay
          muted
          playsinline
        />
        <div
          v-if="running"
          class="sems-camera__frame"
          aria-hidden="true"
        >
          <span class="sems-camera__line" />
        </div>
        <div
          v-else-if="!error"
          class="sems-camera__placeholder"
        >
          正在打开摄像头…
        </div>
      </div>

      <el-alert
        v-if="error"
        class="sems-camera__alert"
        type="warning"
        :closable="false"
        show-icon
        :title="error.message"
      />

      <div
        v-if="showManual"
        class="sems-camera__manual"
      >
        <el-input
          v-model="manual"
          placeholder="无法扫码时，手动输入袋码"
          clearable
          aria-label="手动输入袋码"
          @keydown="onManualKey"
        />
        <el-button
          type="primary"
          plain
          :disabled="!manual.trim()"
          @click="submitManual"
        >
          加入
        </el-button>
      </div>
      <p
        v-if="hint"
        class="sems-muted"
      >
        {{ hint }}
      </p>
    </div>
  </component>
</template>

<style scoped>
.sems-camera {
  display: flex;
  flex-direction: column;
  gap: var(--sems-space-3);
  min-width: 0;
}

.sems-camera__viewport {
  position: relative;
  width: 100%;
  aspect-ratio: 4 / 3;
  overflow: hidden;
  border-radius: var(--sems-radius-md);
  background-color: var(--sems-text-primary);
}

.sems-camera__video {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.sems-camera__placeholder {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--sems-bg-card);
  font-size: 13px;
}

/* 取景框：四边留白，线框取主色；四角加粗便于对准 */
.sems-camera__frame {
  --sems-camera-frame-h: 70%;
  position: absolute;
  top: 15%;
  right: 12%;
  bottom: 15%;
  left: 12%;
  border: 2px solid var(--sems-color-primary);
  border-radius: var(--sems-radius-md);
  overflow: hidden;
}

/* 百分比高度不能直接用于 translateY 的 calc，这里用容器查询单位兜底：取景框高度 = 视口高度 × 0.7 */
@supports (height: 1cqh) {
  .sems-camera__viewport {
    container-type: size;
  }

  .sems-camera__frame {
    --sems-camera-frame-h: 70cqh;
  }
}

/* 扫描线：从上到下循环，提示正在识别。只动 transform（不触发布局），缓动用控件曲线 */
.sems-camera__line {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  height: 2px;
  background-color: var(--sems-color-primary);
  animation: sems-camera-scan 2.4s var(--sems-ease-control) infinite;
}

@keyframes sems-camera-scan {
  0%,
  100% {
    transform: translateY(0);
  }
  50% {
    /* 取景框高度减去线高 */
    transform: translateY(calc(var(--sems-camera-frame-h, 300px) - 2px));
  }
}

.sems-camera__alert {
  align-items: flex-start;
}

.sems-camera__manual {
  display: flex;
  align-items: center;
  gap: var(--sems-space-2);
}

.sems-camera__manual .el-input {
  flex: 1;
  min-width: 0;
}

@media (prefers-reduced-motion: reduce) {
  .sems-camera__line {
    animation: none;
  }
}
</style>
