// 压测脚本的环境默认值。每个压测脚本第一行导入本模块：ESM 按导入顺序求值，先于 ../api/lib/env.mjs 读取环境变量。
// 默认只指向 T3 自己的 8083 实例（Redis 库 2）；8080/8082 属于其他测试线，禁止作为压测目标。
process.env.SEMS_BASE_URL ??= 'http://127.0.0.1:8083'
process.env.SEMS_REDIS_DB ??= '2'

const base = process.env.SEMS_BASE_URL
if (/:(8080|8082)(\/|$)/.test(base)) throw new Error(`T3 禁止连接 ${base}（8080/8082 属于其他测试线）`)
if (base.includes(':8083') && process.env.SEMS_REDIS_DB !== '2') {
  throw new Error('8083 实例使用 Redis 库 2，SEMS_REDIS_DB 与之不一致')
}
