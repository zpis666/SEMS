// 测试账号登记：tests/.local/accounts.json（gitignore，含口令，勿打印、勿入报告）
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { LOCAL_DIR, ensureDir } from './env.mjs'

const FILE = join(LOCAL_DIR, 'accounts.json')

export function loadAccounts() {
  if (!existsSync(FILE)) return {}
  try { return JSON.parse(readFileSync(FILE, 'utf8')) } catch { return {} }
}

// label 例：seedPlatform、api-admin、sec-admin、perf-admin、ngx-admin
export function saveAccount(label, account) {
  ensureDir(LOCAL_DIR)
  const all = loadAccounts() // 先读后合并，避免覆盖其他进程刚写入的内容
  all[label] = { ...account }
  writeFileSync(FILE, `${JSON.stringify(all, null, 2)}\n`, 'utf8')
}

export function getAccount(label) {
  const a = loadAccounts()[label]
  if (!a) throw new Error(`tests/.local/accounts.json 缺少账号 ${label}，请先运行 node tests/api/bootstrap.mjs`)
  return a
}
