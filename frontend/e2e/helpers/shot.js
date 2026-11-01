// 截图落盘：文档/测试附件/{yyyy-MM-dd}/，文件名含用例编号与视口（SDS 12.6、12.9）。
// fullPage: false，保证截图尺寸即视口尺寸（1440×900 或 390×844）。
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { REPO } from './accounts.js'

export function dayStamp(date = new Date()) {
  const pad = (n) => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

export function attachmentDir(date = new Date()) {
  const dir = join(REPO, '文档', '测试附件', dayStamp(date))
  mkdirSync(dir, { recursive: true })
  return dir
}

// 项目名到视口数字：desktop → 1440，mobile → 390
export function viewportTag(testInfo) {
  return testInfo.project.name === 'mobile' ? '390' : '1440'
}

// name 只允许 ASCII 字母数字与短横线，避免路径问题
export async function snap(page, testInfo, caseId, name) {
  const slug = name.replace(/[^A-Za-z0-9-]/g, '-').replace(/-+/g, '-')
  const file = join(attachmentDir(), `${caseId}-${viewportTag(testInfo)}-${slug}.png`)
  await page.waitForTimeout(400)
  await page.screenshot({ path: file, fullPage: false })
  return file
}
