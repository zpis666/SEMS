// 文件下载（二维码 PNG、批次 ZIP）

// 触发浏览器下载；对象 URL 延迟释放，兼容部分浏览器在点击后立即释放会中断下载的情况
export function saveBlob(blob, filename) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

// 解析 Content-Disposition 的文件名；filename* (RFC 5987) 优先于 filename
export function filenameFromDisposition(header, fallback = 'download') {
  if (!header) return fallback
  const star = /filename\*\s*=\s*(?:UTF-8'')?([^;]+)/i.exec(header)
  if (star) {
    try {
      return decodeURIComponent(star[1].trim().replace(/^"|"$/g, ''))
    } catch {
      // 编码异常时继续尝试普通 filename
    }
  }
  const plain = /filename\s*=\s*"?([^";]+)"?/i.exec(header)
  return plain ? plain[1].trim() : fallback
}
