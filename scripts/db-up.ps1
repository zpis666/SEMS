#Requires -Version 7
<#
.SYNOPSIS
  启动 SEMS 本地 MySQL 8.0 + Redis 7（SDS 11.3）。
.DESCRIPTION
  1. 首次运行时由 deploy/docker/.env.example 生成 .env（随机口令与 JWT 密钥，不入库）
  2. docker compose up 并等待健康检查通过（空数据卷时自动执行 deploy/sql 的 V1、V2）
  3. 执行 V3__grants.sql.example（口令取自 .env，主机部分改为 '%'），创建或同步 sems_app、sems_ops
  可重复执行。修改 deploy/sql 后请用 db-reset.ps1 重建。
#>
. (Join-Path $PSScriptRoot '_common.ps1')

Write-Step '检查 Docker'
Assert-DockerRunning

Write-Step '准备 deploy/docker/.env'
$envMap = Initialize-DotEnv

$running = @(docker ps --filter "label=com.docker.compose.project=sems-v1" --format '{{.Names}}')
if ($running.Count -lt 2) {
    foreach ($p in @([int]$envMap.MYSQL_PORT, [int]$envMap.REDIS_PORT)) {
        if (-not (Test-PortFree $p)) {
            throw "端口 $p 已被占用（可能是旧版 0.1.3 的容器或本机其他服务）。请修改 deploy/docker/.env 中的 MYSQL_PORT/REDIS_PORT 后重试。"
        }
    }
}

Write-Step '启动容器并等待健康检查（首次初始化约需 30~60 秒）'
try {
    Invoke-Compose up -d --wait --wait-timeout 240
} catch {
    Write-Warn2 'MySQL 最近日志：'
    docker logs --tail 40 $MysqlContainer 2>&1 | ForEach-Object { Write-Host "    $_" }
    throw
}

Write-Step '创建或同步数据库账号 sems_app / sems_ops（开发环境主机为 %）'
$grants = Get-Content -LiteralPath (Join-Path $SqlDir 'V3__grants.sql.example') -Raw -Encoding utf8
$grants = $grants.Replace('<APP_PASSWORD>', $envMap.SEMS_APP_DB_PASSWORD).
                  Replace('<OPS_PASSWORD>', $envMap.SEMS_OPS_DB_PASSWORD).
                  Replace("'127.0.0.1'", "'%'")
# CREATE USER IF NOT EXISTS 不会更新已有账号的口令，追加 ALTER USER 使其与 .env 保持一致
$grants += @"

ALTER USER 'sems_app'@'%' IDENTIFIED BY '$($envMap.SEMS_APP_DB_PASSWORD)';
ALTER USER 'sems_ops'@'%' IDENTIFIED BY '$($envMap.SEMS_OPS_DB_PASSWORD)';
"@
Invoke-MysqlRoot $grants $envMap

Write-Step '核对'
$summary = Invoke-MysqlRoot @"
SELECT CONCAT('表数量: ', COUNT(*)) FROM information_schema.TABLES WHERE TABLE_SCHEMA = 'sems';
SELECT CONCAT('初始账号: ', COUNT(*)) FROM sems.sys_user;
SELECT CONCAT('应用账号: ', GROUP_CONCAT(CONCAT(user, '@', host) ORDER BY user)) FROM mysql.user WHERE user IN ('sems_app', 'sems_ops');
SELECT CONCAT('MySQL 版本: ', VERSION());
"@ $envMap
$summary | Where-Object { $_ } | ForEach-Object { Write-Ok $_ }
$redisPing = docker exec $RedisContainer redis-cli ping
Write-Ok "Redis: $redisPing"

Write-Host ''
Write-Host "MySQL  127.0.0.1:$($envMap.MYSQL_PORT)  库 sems  应用账号 sems_app" -ForegroundColor Green
Write-Host "Redis  127.0.0.1:$($envMap.REDIS_PORT)" -ForegroundColor Green
Write-Host '口令见 deploy/docker/.env。运行后端前先执行：. .\scripts\dev-env.ps1' -ForegroundColor Green
