// 一次性引导（可重复执行）：
//   1) 种子平台管理员 13800000000 用初始口令登录并强制改密；
//   2) 为 api / sec / perf / ngx 四条测试线各创建一个独立的平台管理员（各自改密后登记）。
// 之后各测试线只用自己的 <线>-admin 账号，不得改动种子账号的口令/状态/角色（东区、西区站管与演示用户留给接口回归做初始态用例）。
// 用法（后端已启动）：node tests/api/bootstrap.mjs
import { call, loginOrThrow, randomPassword, randomPhone } from './lib/client.mjs'
import { getAccount, loadAccounts, saveAccount } from './lib/accounts.mjs'
import { SEED, seedInitialPassword } from './lib/env.mjs'

const accounts = loadAccounts()

async function firstLoginRotate(phone, initial, label, extra) {
  let s = await loginOrThrow(phone, initial)
  const password = randomPassword()
  if (s.user?.mustChangePassword) {
    await call('PUT', '/users/me/password', { token: s.token, body: { oldPassword: initial, newPassword: password } })
    saveAccount(label, { phone, password, ...extra })
  } else {
    throw new Error(`${label} 已不是初始口令状态，但本地没有登记口令；请 db-reset 后重跑`)
  }
}

if (!accounts.seedPlatform) {
  await firstLoginRotate(SEED.platform, seedInitialPassword(), 'seedPlatform', { role: 'PLATFORM_ADMIN' })
  console.log('seedPlatform：已改密并登记')
}
const seed = getAccount('seedPlatform')
const { token } = await loginOrThrow(seed.phone, seed.password)

const prefix = { api: '136', sec: '135', perf: '134', ngx: '133' }
for (const line of Object.keys(prefix)) {
  const label = `${line}-admin`
  if (loadAccounts()[label]) continue
  const phone = randomPhone(prefix[line])
  const created = await call('POST', '/users', { token, body: { phone, nickname: `${line}测试管理员`, role: 'PLATFORM_ADMIN' } })
  await firstLoginRotate(phone, created.initialPassword, label, { role: 'PLATFORM_ADMIN' })
  console.log(`${label}：已创建并登记（${phone.slice(0, 3)}****${phone.slice(-4)}）`)
}
console.log('引导完成。账号登记在 tests/.local/accounts.json（gitignore，勿打印）。')
