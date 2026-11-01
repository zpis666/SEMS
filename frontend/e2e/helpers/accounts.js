// 测试账号与口令（F3 E2E）。口令只在内存与本地文件中使用，不打印、不写入报告。
// 种子账号口令：已改密的取 e2e/.accounts.local.json（gitignore）；没有记录时取 V2 脚本注释中的初始口令。
import { randomBytes, randomInt } from 'node:crypto'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
export const FRONTEND = resolve(HERE, '..', '..')
export const REPO = resolve(FRONTEND, '..')
const ACCOUNTS_FILE = join(FRONTEND, 'e2e', '.accounts.local.json')

// 种子账号（deploy/sql/V2__init_data.sql）
export const SEED = {
  platform: { phone: '13800000000', label: '平台管理员' },
  eastAdmin: { phone: '13800000001', label: '东区站站管', stationCode: 'ST001' },
  westAdmin: { phone: '13800000002', label: '西区站站管', stationCode: 'ST002' },
  demoUser: { phone: '13900000001', label: '演示用户' },
}

// 从 V2 脚本注释读取初始口令（不打印）
export function initialPassword() {
  const sql = readFileSync(join(REPO, 'deploy/sql/V2__init_data.sql'), 'utf8')
  const match = /初始密码：([^\s（]+)/.exec(sql)
  if (!match) throw new Error('未能从 V2 脚本读取初始密码')
  return match[1]
}

function readStoredFile() {
  if (!existsSync(ACCOUNTS_FILE)) return {}
  try {
    return JSON.parse(readFileSync(ACCOUNTS_FILE, 'utf8'))
  } catch {
    return {}
  }
}

// 种子账号当前口令：本地记录优先，否则初始口令
export function seedPassword(phone) {
  return readStoredFile().passwords?.[phone] ?? initialPassword()
}

// 先读后合并再写，避免覆盖其他脚本刚保存的口令
export function saveSeedPassword(phone, password) {
  const data = readStoredFile()
  const passwords = { ...(data.passwords ?? {}), [phone]: password }
  const body = { note: '联调与 E2E 账号口令，本地保存，勿入库', passwords }
  writeFileSync(ACCOUNTS_FILE, `${JSON.stringify(body, null, 2)}\n`, 'utf8')
}

// 新口令：8~32 位，含字母与数字，不含空白（C-18）
export function newPassword() {
  return `Ft${randomBytes(5).toString('hex')}9`
}

// 随机手机号（11 位，符合 ^1[3-9]\d{9}$）；每次用例造一个新账号，避免共用额度（C-01）
export function randomPhone(prefix = '137') {
  let digits = ''
  for (let i = 0; i < 11 - prefix.length; i += 1) digits += String(randomInt(10))
  return `${prefix}${digits}`
}
