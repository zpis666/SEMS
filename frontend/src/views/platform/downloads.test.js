import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ElMessage } from 'element-plus'
import { downloadQrcodeZip } from '@/api/bag'
import { saveBlob } from '@/utils/download'
import { downloadBatchZip } from '@/views/platform/downloads'

// PG-21 批次二维码 ZIP：文件非空才落盘；文件名取 Content-Disposition
vi.mock('element-plus', () => ({
  ElMessage: { error: vi.fn(), success: vi.fn(), warning: vi.fn() },
}))
vi.mock('@/api/bag', () => ({ downloadQrcodeZip: vi.fn() }))
vi.mock('@/utils/download', async (importOriginal) => ({
  ...(await importOriginal()),
  saveBlob: vi.fn(),
}))

describe('downloadBatchZip', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('非空 ZIP 按响应头文件名保存', async () => {
    const blob = new Blob(['zip-bytes'], { type: 'application/zip' })
    downloadQrcodeZip.mockResolvedValue({
      data: blob,
      headers: { 'content-disposition': 'attachment; filename="qrcodes-B1.zip"' },
    })
    await expect(downloadBatchZip('B1')).resolves.toBe(true)
    expect(downloadQrcodeZip).toHaveBeenCalledWith('B1')
    expect(saveBlob).toHaveBeenCalledWith(blob, 'qrcodes-B1.zip')
    expect(ElMessage.error).not.toHaveBeenCalled()
  })

  it('响应头缺失时回退为批次号文件名', async () => {
    downloadQrcodeZip.mockResolvedValue({ data: new Blob(['x']), headers: {} })
    await downloadBatchZip('B2')
    expect(saveBlob).toHaveBeenCalledWith(expect.any(Blob), 'B2.zip')
  })

  it('空文件不保存，并提示重试', async () => {
    downloadQrcodeZip.mockResolvedValue({ data: new Blob([]), headers: {} })
    await expect(downloadBatchZip('B3')).resolves.toBe(false)
    expect(saveBlob).not.toHaveBeenCalled()
    expect(ElMessage.error).toHaveBeenCalledWith('二维码文件为空，请稍后重试')
  })
})
