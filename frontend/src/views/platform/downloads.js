import { ElMessage } from 'element-plus'
import { downloadQrcodeZip } from '@/api/bag'
import { filenameFromDisposition, saveBlob } from '@/utils/download'

// 按建档批次下载二维码 ZIP（PG-21，UC-P-02）。失败由请求层提示；文件为空时单独提示，避免保存空文件。
export async function downloadBatchZip(batchNo) {
  const res = await downloadQrcodeZip(batchNo)
  const blob = res.data
  if (!blob || blob.size === 0) {
    ElMessage.error('二维码文件为空，请稍后重试')
    return false
  }
  saveBlob(blob, filenameFromDisposition(res.headers?.['content-disposition'], `${batchNo}.zip`))
  return true
}
