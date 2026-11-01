import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { filenameFromDisposition, saveBlob } from '@/utils/download'

describe('filenameFromDisposition', () => {
  it('解析 filename 参数', () => {
    expect(filenameFromDisposition('attachment; filename="BB202611010001.zip"')).toBe('BB202611010001.zip')
    expect(filenameFromDisposition('attachment; filename=bag.png')).toBe('bag.png')
  })

  it('filename* 优先并做 UTF-8 解码', () => {
    expect(filenameFromDisposition("attachment; filename=\"fallback.zip\"; filename*=UTF-8''%E4%B8%AD%E6%96%87.zip")).toBe(
      '中文.zip',
    )
  })

  it('缺省或无法解析时使用回退名', () => {
    expect(filenameFromDisposition(undefined, 'download.zip')).toBe('download.zip')
    expect(filenameFromDisposition('inline', 'x.png')).toBe('x.png')
  })
})

describe('saveBlob', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    URL.createObjectURL = vi.fn(() => 'blob:mock-url')
    URL.revokeObjectURL = vi.fn()
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it('创建临时链接触发下载，并延迟释放对象 URL', () => {
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    saveBlob(new Blob(['x']), 'SJB.png')

    expect(click).toHaveBeenCalledTimes(1)
    expect(document.querySelector('a[download]')).toBeNull() // 用后移除
    expect(URL.revokeObjectURL).not.toHaveBeenCalled()
    vi.advanceTimersByTime(1000)
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:mock-url')
  })
})
