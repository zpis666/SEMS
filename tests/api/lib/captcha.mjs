// 验证码答案只存在 Redis（SDS 9.2，无测试开关）：经 docker exec 读 sems:captcha:{id}。
// Redis 口令经环境变量 REDISCLI_AUTH 传给容器内 redis-cli，不进命令行、不打印。
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { REDIS_CONTAINER, REDIS_DB, readDotEnv } from './env.mjs'

const run = promisify(execFile)
let redisPassword

export async function redisCli(args) {
  redisPassword ??= readDotEnv().REDIS_PASSWORD
  const { stdout } = await run(
    'docker',
    ['exec', '-e', 'REDISCLI_AUTH', REDIS_CONTAINER, 'redis-cli', '-n', REDIS_DB, '--raw', ...args],
    { env: { ...process.env, REDISCLI_AUTH: redisPassword }, maxBuffer: 16 * 1024 * 1024 },
  )
  return stdout.trim()
}

export async function captchaAnswer(captchaId) {
  const code = await redisCli(['GET', `sems:captcha:${captchaId}`])
  if (!code) throw new Error('Redis 中没有该验证码（已过期或 SEMS_REDIS_DB 与后端实例不一致）')
  return code
}
