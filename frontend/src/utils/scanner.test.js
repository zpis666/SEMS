import { afterEach, describe, expect, it, vi } from 'vitest'
import { CameraError, cameraErrorReason, createDecoder, openCamera } from '@/utils/scanner'

// 扫码降级链（NFR-USE-03）与摄像头错误原因映射（NFR-USE-04）
describe('扫码降级链', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('无 BarcodeDetector 时降级到 jsQR', () => {
    expect(createDecoder().kind).toBe('jsqr')
  })

  it('有 BarcodeDetector 时优先使用原生识别，并返回 rawValue', async () => {
    const detect = vi.fn(async () => [{ rawValue: 'https://sems.example.com/m/bag/SJB-L-2609-00001-5' }])
    vi.stubGlobal(
      'BarcodeDetector',
      class {
        constructor(options) {
          this.options = options
        }
        detect(source) {
          return detect(source)
        }
      },
    )
    const decoder = createDecoder()
    expect(decoder.kind).toBe('native')
    await expect(decoder.decode({})).resolves.toBe('https://sems.example.com/m/bag/SJB-L-2609-00001-5')
  })

  it('原生识别构造失败时降级到 jsQR', () => {
    vi.stubGlobal(
      'BarcodeDetector',
      class {
        constructor() {
          throw new TypeError('unsupported format')
        }
      },
    )
    expect(createDecoder().kind).toBe('jsqr')
  })

  it('原生识别抛错时本帧视为无码', async () => {
    vi.stubGlobal(
      'BarcodeDetector',
      class {
        detect() {
          return Promise.reject(new Error('InvalidStateError'))
        }
      },
    )
    await expect(createDecoder().decode({})).resolves.toBeNull()
  })
})

describe('摄像头错误原因', () => {
  it.each([
    ['NotAllowedError', 'denied'],
    ['PermissionDeniedError', 'denied'],
    ['NotFoundError', 'no-device'],
    ['OverconstrainedError', 'no-device'],
    ['NotReadableError', 'busy'],
    ['SecurityError', 'insecure'],
    ['AbortError', 'unknown'],
  ])('%s → %s', (name, reason) => {
    expect(cameraErrorReason({ name })).toBe(reason)
  })

  it('非安全上下文直接报 insecure', async () => {
    const original = Object.getOwnPropertyDescriptor(window, 'isSecureContext')
    Object.defineProperty(window, 'isSecureContext', { configurable: true, value: false })
    try {
      await expect(openCamera()).rejects.toBeInstanceOf(CameraError)
      await expect(openCamera()).rejects.toMatchObject({ reason: 'insecure' })
    } finally {
      if (original) Object.defineProperty(window, 'isSecureContext', original)
    }
  })

  it('getUserMedia 被拒绝时映射为 denied，并带中文文案', async () => {
    Object.defineProperty(window, 'isSecureContext', { configurable: true, value: true })
    const getUserMedia = vi.fn(() => Promise.reject(Object.assign(new Error('denied'), { name: 'NotAllowedError' })))
    Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia } })
    try {
      const err = await openCamera().catch((e) => e)
      expect(err.reason).toBe('denied')
      expect(err.message).toBe('摄像头权限被拒绝，请在浏览器设置中允许后重试')
      expect(getUserMedia).toHaveBeenCalledWith({ video: { facingMode: 'environment' } })
    } finally {
      delete navigator.mediaDevices
    }
  })
})
