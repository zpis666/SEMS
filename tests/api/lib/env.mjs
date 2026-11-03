// 测试公共配置：被 tests/api、tests/perf、tests/nginx 的 Node 脚本共用（Node 24，零依赖）。
// 口令只从 deploy/docker/.env 与 tests/.local/ 读取，不打印、不写入证据。
import { existsSync, mkdirSync, readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
export const LOCAL_DIR = join(ROOT, 'tests', '.local') // gitignore：账号口令、令牌缓存
export const EVIDENCE_ROOT = process.env.SEMS_EVIDENCE_ROOT ?? join(ROOT, 'tests', 'evidence') // gitignore

// 后端地址与 Redis 库号可由环境变量覆盖：第二实例 SEMS_BASE_URL=http://127.0.0.1:8082 SEMS_REDIS_DB=1
export const BASE_URL = process.env.SEMS_BASE_URL ?? 'http://127.0.0.1:8080'
export const API_BASE = `${BASE_URL}/api/v1`
export const REDIS_DB = String(process.env.SEMS_REDIS_DB ?? '0')
export const REDIS_CONTAINER = process.env.SEMS_REDIS_CONTAINER ?? 'sems-v1-redis'

export function readDotEnv() {
  const file = join(ROOT, 'deploy', 'docker', '.env')
  if (!existsSync(file)) throw new Error('缺少 deploy/docker/.env，请先运行 scripts/db-up.ps1')
  const out = {}
  for (const line of readFileSync(file, 'utf8').split(/\r?\n/)) {
    const m = /^\s*([A-Z0-9_]+)\s*=(.*)$/.exec(line)
    if (m) out[m[1]] = m[2].trim()
  }
  return out
}

export function ensureDir(dir) {
  mkdirSync(dir, { recursive: true })
  return dir
}

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

// 从 V2 脚本注释读取种子账号初始口令（该口令本就写在仓库文档中，见 SDS 9.2）
export function seedInitialPassword() {
  const sql = readFileSync(join(ROOT, 'deploy', 'sql', 'V2__init_data.sql'), 'utf8')
  const m = /初始密码：([^\s（]+)/.exec(sql)
  if (!m) throw new Error('未能从 V2__init_data.sql 读取初始密码')
  return m[1]
}

export const SEED = {
  platform: '13800000000',
  eastAdmin: '13800000001', // 东区站（ST001）
  westAdmin: '13800000002', // 西区站（ST002）
  demoUser: '13900000001',
}
