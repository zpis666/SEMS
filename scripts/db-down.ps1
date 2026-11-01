#Requires -Version 7
<#
.SYNOPSIS
  停止 SEMS 本地 MySQL 与 Redis，保留数据卷（数据不丢）。删数据请用 db-reset.ps1。
#>
. (Join-Path $PSScriptRoot '_common.ps1')

Assert-DockerRunning
if (-not (Test-Path -LiteralPath $EnvFile)) {
    Write-Ok '尚未生成 .env，没有可停止的环境。'
    return
}
Write-Step '停止容器（保留数据卷 sems-v1-mysql-data、sems-v1-redis-data）'
Invoke-Compose down
Write-Ok '已停止。'
