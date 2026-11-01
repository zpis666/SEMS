#Requires -Version 7
# SEMS 本地脚本公共函数（被 db-up / db-down / db-reset / check-env 点引用，不单独运行）

$ErrorActionPreference = 'Stop'

$script:RepoRoot    = Split-Path -Parent $PSScriptRoot
$script:DockerDir   = Join-Path $RepoRoot 'deploy/docker'
$script:ComposeFile = Join-Path $DockerDir 'docker-compose.yml'
$script:EnvFile     = Join-Path $DockerDir '.env'
$script:EnvExample  = Join-Path $DockerDir '.env.example'
$script:SqlDir      = Join-Path $RepoRoot 'deploy/sql'
$script:MysqlContainer = 'sems-v1-mysql'
$script:RedisContainer = 'sems-v1-redis'

function Write-Step([string]$msg) { Write-Host "==> $msg" -ForegroundColor Cyan }
function Write-Ok([string]$msg)   { Write-Host "    $msg" -ForegroundColor Green }
function Write-Warn2([string]$msg){ Write-Host "    $msg" -ForegroundColor Yellow }

# 读取 KEY=VALUE 格式的 .env（忽略注释与空行），返回有序哈希表
function Read-DotEnv([string]$path) {
    $map = [ordered]@{}
    foreach ($line in Get-Content -LiteralPath $path -Encoding utf8) {
        if ($line -match '^\s*#' -or $line -notmatch '=') { continue }
        $k, $v = $line -split '=', 2
        $map[$k.Trim()] = $v.Trim()
    }
    return $map
}

# 生成密码学随机的字母数字串
function New-RandomAlnum([int]$length = 32) {
    $alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789'
    $sb = [System.Text.StringBuilder]::new()
    while ($sb.Length -lt $length) {
        foreach ($b in [System.Security.Cryptography.RandomNumberGenerator]::GetBytes(64)) {
            # 拒绝采样，避免取模偏差
            if ($b -lt (256 - (256 % $alphabet.Length)) -and $sb.Length -lt $length) {
                [void]$sb.Append($alphabet[$b % $alphabet.Length])
            }
        }
    }
    return $sb.ToString()
}

function New-JwtSecret {
    return [Convert]::ToBase64String([System.Security.Cryptography.RandomNumberGenerator]::GetBytes(48))
}

# .env 不存在时按模板生成；已存在时只补齐空值，不覆盖已有值
function Initialize-DotEnv {
    $generators = @{
        MYSQL_ROOT_PASSWORD  = { New-RandomAlnum 32 }
        SEMS_APP_DB_PASSWORD = { New-RandomAlnum 32 }
        SEMS_OPS_DB_PASSWORD = { New-RandomAlnum 32 }
        REDIS_PASSWORD       = { New-RandomAlnum 32 }
        SEMS_JWT_SECRET      = { New-JwtSecret }
    }
    $source = if (Test-Path -LiteralPath $EnvFile) { $EnvFile } else { $EnvExample }
    $created = $source -eq $EnvExample
    $filled = @()
    $lines = foreach ($line in Get-Content -LiteralPath $source -Encoding utf8) {
        if ($line -match '^\s*([A-Z0-9_]+)\s*=\s*$' -and $generators.ContainsKey($Matches[1])) {
            $filled += $Matches[1]
            "$($Matches[1])=$(& $generators[$Matches[1]])"
        } else { $line }
    }
    if ($created -or $filled.Count -gt 0) {
        Set-Content -LiteralPath $EnvFile -Value $lines -Encoding utf8NoBOM
    }
    if ($created) { Write-Ok "已生成 $EnvFile（随机口令，不入库）" }
    elseif ($filled.Count -gt 0) { Write-Ok "已补齐 .env 中的空值：$($filled -join ', ')" }
    return Read-DotEnv $EnvFile
}

function Assert-DockerRunning {
    docker info *> $null
    if ($LASTEXITCODE -ne 0) {
        throw 'Docker 未运行：请先启动 Docker Desktop，并用 docker info 确认。'
    }
}

function Invoke-Compose {
    docker compose -f $ComposeFile --env-file $EnvFile @args
    if ($LASTEXITCODE -ne 0) { throw "docker compose $($args -join ' ') 失败（退出码 $LASTEXITCODE）" }
}

# 检查宿主端口是否被本项目容器以外的进程占用
function Test-PortFree([int]$port) {
    $listen = Get-NetTCPConnection -State Listen -LocalPort $port -ErrorAction SilentlyContinue
    return -not $listen
}

# 以 root 在容器内执行 SQL（口令经环境变量传入，不出现在 mysql 命令行）
function Invoke-MysqlRoot([string]$sql, [hashtable]$envMap, [string]$database = 'sems') {
    $sql | docker exec -i -e "MYSQL_PWD=$($envMap.MYSQL_ROOT_PASSWORD)" $MysqlContainer mysql --user=root --skip-column-names --default-character-set=utf8mb4 $database
    if ($LASTEXITCODE -ne 0) { throw "MySQL 执行失败（退出码 $LASTEXITCODE）" }
}
