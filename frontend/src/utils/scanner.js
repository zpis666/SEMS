import jsQR from 'jsqr'

// 无 UI 的解码降级链（NFR-USE-03）：BarcodeDetector → jsQR → 手输（手输由页面提供）。
// 摄像头 UI 在 components/CameraScanner（F1B）。

export const SCAN_FORMATS = ['qr_code']

export function hasBarcodeDetector() {
  return typeof window !== 'undefined' && 'BarcodeDetector' in window
}

// 返回 { kind: 'native' | 'jsqr', decode(source) }；decode 解出字符串，本帧无码或识别异常返回 null
export function createDecoder() {
  if (hasBarcodeDetector()) {
    try {
      const detector = new window.BarcodeDetector({ formats: SCAN_FORMATS })
      return {
        kind: 'native',
        decode: async (source) => {
          try {
            const codes = await detector.detect(source)
            return codes[0]?.rawValue ?? null
          } catch {
            return null
          }
        },
      }
    } catch {
      // 构造失败（如不支持该格式）时降级到 jsQR
    }
  }
  return { kind: 'jsqr', decode: decodeWithJsQR }
}

let canvas = null

// 把视频帧或图片画到离屏 canvas，再交给 jsQR 解码
export function decodeWithJsQR(source) {
  const width = source.videoWidth || source.naturalWidth || source.width
  const height = source.videoHeight || source.naturalHeight || source.height
  if (!width || !height) return null
  if (!canvas) canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) return null
  ctx.drawImage(source, 0, 0, width, height)
  const { data } = ctx.getImageData(0, 0, width, height)
  const hit = jsQR(data, width, height, { inversionAttempts: 'dontInvert' })
  return hit ? hit.data : null
}

// 摄像头错误原因（NFR-USE-04：给用户可读的原因，不展示英文报文）
export const CAMERA_REASON_TEXT = {
  insecure: '摄像头需要 HTTPS 或 localhost 环境，请改用手动输入袋码',
  unsupported: '当前浏览器不支持摄像头，请改用手动输入袋码',
  denied: '摄像头权限被拒绝，请在浏览器设置中允许后重试',
  'no-device': '未检测到可用的摄像头',
  busy: '摄像头正被其他应用占用',
  unknown: '无法打开摄像头，请改用手动输入袋码',
}

export class CameraError extends Error {
  constructor(reason, cause) {
    super(CAMERA_REASON_TEXT[reason], { cause })
    this.name = 'CameraError'
    this.reason = reason
  }
}

// DOMException 名称 → 原因码
export function cameraErrorReason(err) {
  switch (err?.name) {
    case 'NotAllowedError':
    case 'PermissionDeniedError':
      return 'denied'
    case 'NotFoundError':
    case 'DevicesNotFoundError':
    case 'OverconstrainedError':
      return 'no-device'
    case 'NotReadableError':
    case 'TrackStartError':
      return 'busy'
    case 'SecurityError':
      return 'insecure'
    default:
      return 'unknown'
  }
}

// 打开后置摄像头；失败时抛 CameraError（reason 为上表的键）
export async function openCamera() {
  if (typeof window === 'undefined' || !window.isSecureContext) {
    throw new CameraError('insecure')
  }
  if (!navigator.mediaDevices?.getUserMedia) {
    throw new CameraError('unsupported')
  }
  try {
    return await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } })
  } catch (err) {
    throw new CameraError(cameraErrorReason(err), err)
  }
}
