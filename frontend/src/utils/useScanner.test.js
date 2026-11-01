import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CameraError } from '@/utils/scanner'

// 摄像头状态：mock 掉浏览器摄像头与解码器；rAF 由测试手动触发，时间由 performance.now 控制
const openCamera = vi.fn()
const decode = vi.fn()

vi.mock('@/utils/scanner', async (importOriginal) => {
  const original = await importOriginal()
  return {
    ...original,
    openCamera: (...args) => openCamera(...args),
    createDecoder: () => ({ kind: 'jsqr', decode }),
  }
})

const { useScanner, SCAN_PAUSE_MS } = await import('@/utils/useScanner')

function fakeStream() {
  const tracks = [{ stop: vi.fn() }, { stop: vi.fn() }]
  return { getTracks: () => tracks, tracks }
}

function fakeVideo() {
  return { readyState: 4, srcObject: null, muted: false, setAttribute: vi.fn(), play: vi.fn(async () => {}) }
}

describe('useScanner', () => {
  let frames
  let clock

  beforeEach(() => {
    openCamera.mockReset()
    decode.mockReset()
    frames = []
    clock = 1000
    vi.stubGlobal(
      'requestAnimationFrame',
      vi.fn((cb) => {
        frames.push(cb)
        return frames.length
      }),
    )
    vi.stubGlobal('cancelAnimationFrame', vi.fn())
    vi.spyOn(performance, 'now').mockImplementation(() => clock)
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  // 执行一帧（模拟 requestAnimationFrame 回调）
  async function runFrame() {
    const cb = frames.shift()
    if (cb) await cb()
  }

  it('摄像头打开失败时给出 CameraError，不进入扫描状态', async () => {
    openCamera.mockRejectedValue(new CameraError('denied'))
    const scanner = useScanner()
    await scanner.start(fakeVideo())
    expect(scanner.running.value).toBe(false)
    expect(scanner.error.value).toBeInstanceOf(CameraError)
    expect(scanner.error.value.reason).toBe('denied')
  })

  it('解出袋码后回调 onDetected，并在暂停期内不再解码', async () => {
    openCamera.mockResolvedValue(fakeStream())
    decode.mockResolvedValue('SJB-L-2609-00001-5')
    const onDetected = vi.fn()
    const scanner = useScanner({ onDetected })
    await scanner.start(fakeVideo())

    await runFrame()
    expect(onDetected).toHaveBeenCalledWith('SJB-L-2609-00001-5')
    expect(decode).toHaveBeenCalledTimes(1)

    // 暂停窗口内（1 秒）的下一帧不解码，防止同一张码被重复加入
    clock += SCAN_PAUSE_MS - 100
    await runFrame()
    expect(decode).toHaveBeenCalledTimes(1)

    clock += 200
    await runFrame()
    expect(decode).toHaveBeenCalledTimes(2)
    scanner.stop()
  })

  it('stop() 释放全部 track 并清空 srcObject', async () => {
    const stream = fakeStream()
    openCamera.mockResolvedValue(stream)
    const video = fakeVideo()
    const scanner = useScanner()
    await scanner.start(video)
    expect(scanner.running.value).toBe(true)
    expect(video.srcObject).toBe(stream)

    scanner.stop()
    for (const track of stream.tracks) expect(track.stop).toHaveBeenCalledTimes(1)
    expect(video.srcObject).toBeNull()
    expect(scanner.running.value).toBe(false)
  })

  it('打开摄像头期间已 stop 时，立即释放刚获得的流', async () => {
    const stream = fakeStream()
    let resolveOpen
    openCamera.mockImplementation(() => new Promise((resolve) => (resolveOpen = resolve)))
    const scanner = useScanner()
    const pending = scanner.start(fakeVideo())
    scanner.stop()
    resolveOpen(stream)
    await pending
    for (const track of stream.tracks) expect(track.stop).toHaveBeenCalled()
    expect(scanner.running.value).toBe(false)
  })
})
