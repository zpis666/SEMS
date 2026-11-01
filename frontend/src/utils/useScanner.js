import { getCurrentInstance, onBeforeUnmount, ref } from 'vue'
import { createDecoder, openCamera } from '@/utils/scanner'

// 摄像头逐帧解码（视觉规范、SDS 10.6.2）：解出一次后暂停 1 秒，防止同一张码被连续加入清单
export const SCAN_PAUSE_MS = 1000
// 解码节流：jsQR 逐帧读取像素较重，约每 120ms 解一次即可
const DECODE_INTERVAL_MS = 120

const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now())

function stopTracks(stream) {
  for (const track of stream.getTracks()) track.stop()
}

/**
 * 摄像头扫码状态（CameraScanner 内部使用）。
 * start(videoEl) 打开后置摄像头并开始解码；stop() 释放所有 track 并清理循环；
 * 组件卸载时自动 stop。打开失败时 error 为 CameraError（reason 见 utils/scanner.js）。
 * @param {{onDetected?: (code: string) => void, pauseMs?: number}} [options]
 */
export function useScanner({ onDetected, pauseMs = SCAN_PAUSE_MS } = {}) {
  const running = ref(false)
  const error = ref(null)

  let stream = null
  let video = null
  let decoder = null
  let rafId = 0
  let busy = false
  let pausedUntil = 0
  let lastDecodeAt = 0
  // 每次 start/stop 递增：丢弃旧循环与"打开摄像头中途被 stop"的异步结果
  let token = 0

  function schedule(myToken) {
    rafId = requestAnimationFrame(() => tick(myToken))
  }

  async function tick(myToken) {
    if (myToken !== token || !running.value) return
    const time = now()
    if (!busy && time >= pausedUntil && time - lastDecodeAt >= DECODE_INTERVAL_MS && video && video.readyState >= 2) {
      busy = true
      lastDecodeAt = time
      try {
        const code = await decoder.decode(video)
        if (myToken === token && code) {
          pausedUntil = now() + pauseMs
          onDetected?.(code)
        }
      } catch {
        // 单帧解码异常不中断扫描
      } finally {
        busy = false
      }
    }
    if (myToken === token && running.value) schedule(myToken)
  }

  async function start(videoEl) {
    if (running.value || !videoEl) return
    error.value = null
    const myToken = ++token
    let opened
    try {
      opened = await openCamera()
    } catch (err) {
      if (myToken === token) error.value = err
      return
    }
    if (myToken !== token) {
      // 打开期间已被 stop：立即释放刚拿到的摄像头
      stopTracks(opened)
      return
    }
    stream = opened
    video = videoEl
    video.srcObject = stream
    video.setAttribute('playsinline', '')
    video.muted = true
    try {
      await video.play()
    } catch {
      // 自动播放被拦截时仍保留流，取景框静止但不影响手动输入
    }
    if (myToken !== token) return
    decoder = createDecoder()
    running.value = true
    schedule(myToken)
  }

  function stop() {
    token += 1
    running.value = false
    if (rafId && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(rafId)
    rafId = 0
    if (stream) stopTracks(stream)
    stream = null
    if (video) {
      video.srcObject = null
      video = null
    }
    decoder = null
  }

  if (getCurrentInstance()) onBeforeUnmount(stop)

  return { running, error, start, stop }
}
