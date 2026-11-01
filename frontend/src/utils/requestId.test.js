import { afterEach, describe, expect, it, vi } from 'vitest'
import { newClientRequestId } from '@/utils/requestId'

const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/

afterEach(() => {
  vi.unstubAllGlobals()
})

// 幂等键（BorrowReq.clientRequestId）必须是 UUID
describe('newClientRequestId', () => {
  it('优先使用 crypto.randomUUID', () => {
    vi.stubGlobal('crypto', { randomUUID: () => '11111111-2222-4333-8444-555555555555' })
    expect(newClientRequestId()).toBe('11111111-2222-4333-8444-555555555555')
  })

  it('无 randomUUID 时用 getRandomValues 生成 UUID v4', () => {
    vi.stubGlobal('crypto', {
      getRandomValues: (arr) => {
        arr.fill(0xff)
        return arr
      },
    })
    const id = newClientRequestId()
    expect(id).toMatch(UUID_V4)
    expect(id).toBe('ffffffff-ffff-4fff-bfff-ffffffffffff')
  })

  it('两次调用结果不同', () => {
    expect(newClientRequestId()).not.toBe(newClientRequestId())
  })

  it('两种随机源都不可用时抛错，不回退到 Math.random', () => {
    vi.stubGlobal('crypto', {})
    expect(() => newClientRequestId()).toThrow()
  })
})
