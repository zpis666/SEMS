#Requires -Version 7
<#
.SYNOPSIS
  删除 SEMS 本地 MySQL 与 Redis 的数据卷并重建（修改 deploy/sql 后使用）。
.DESCRIPTION
  只删除本项目的 sems-v1-mysql-data、sems-v1-redis-data 两个卷，不影响其他项目（含旧版 0.1.3）。
  .env 保留不变，重建后口令与之前相同。
.PARAMETER Force
  跳过确认提示（脚本或自动化中使用）。
#>
param([switch]$Force)
. (Join-Path $PSScriptRoot '_common.ps1')

Assert-DockerRunning
if (-not $Force) {
    $answer = Read-Host '将删除本地 SEMS 数据库与 Redis 的全部数据并重建，输入 yes 继续'
    if ($answer -ne 'yes') { Write-Warn2 '已取消。'; return }
}

if (Test-Path -LiteralPath $EnvFile) {
    Write-Step '停止容器并删除本项目数据卷'
    Invoke-Compose down --volumes
}
& (Join-Path $PSScriptRoot 'db-up.ps1')
