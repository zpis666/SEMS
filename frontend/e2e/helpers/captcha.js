// 验证码答案读取（SDS 9.2：验证码只存 Redis）。
// 经 docker exec 读取 sems-v1-redis 中的答案；口令只经环境变量 REDISCLI_AUTH 传递，不进命令行、不打印。
import { execFile } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { REPO } from './accounts.js'

const execFileAsync = promisify(execFile)
const REDIS_CONTAINER = 'sems-v1-redis'

function readRedisPassword() {
  const env = readFileSync(join(REPO, 'deploy/docker/.env'), 'utf8')
  const match = /^\s*REDIS_PASSWORD\s*=(.*)$/m.exec(env)
  if (!match) throw new Error('deploy/docker/.env 缺少 REDIS_PASSWORD')
  return match[1].trim()
}

export async function captchaAnswer(captchaId) {
  const { stdout } = await execFileAsync(
    'docker',
    ['exec', '-e', 'REDISCLI_AUTH', REDIS_CONTAINER, 'redis-cli', '--raw', 'GET', `sems:captcha:${captchaId}`],
    { env: { ...process.env, REDISCLI_AUTH: readRedisPassword() } },
  )
  const code = stdout.trim()
  if (!code) throw new Error('Redis 中未找到该验证码（可能已过期）')
  return code
}
