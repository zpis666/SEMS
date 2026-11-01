#Requires -Version 7
<#
.SYNOPSIS
  检查本机开发环境是否满足 SEMS 要求（基线第 3、11 章，CLAUDE.md 本机环境）。
.DESCRIPTION
  逐项输出 PASS / WARN / FAIL；存在 FAIL 时退出码为 1。只读检查，不修改任何配置。
#>
. (Join-Path $PSScriptRoot '_common.ps1')
$ErrorActionPreference = 'Continue'

$results = [System.Collections.Generic.List[object]]::new()
function Add-Result([string]$item, [string]$level, [string]$detail) {
    $results.Add([pscustomobject]@{ 项目 = $item; 结果 = $level; 说明 = $detail })
}

# PowerShell
Add-Result 'PowerShell' 'PASS' "pwsh $($PSVersionTable.PSVersion)"

# JDK 21（以 JAVA_HOME 为准；PATH 首个 java 为 Java 8 属已知情况）
if (-not $env:JAVA_HOME) {
    Add-Result 'JDK' 'FAIL' '未设置 JAVA_HOME（应指向 JDK 21，如 E:\tools-env\jdk-21.0.11+10）'
} else {
    $javaExe = Join-Path $env:JAVA_HOME 'bin/java.exe'
    $ver = if (Test-Path -LiteralPath $javaExe) { (& $javaExe -version 2>&1 | Select-Object -First 1).ToString() } else { '' }
    if ($ver -match 'version "21\.') { Add-Result 'JDK' 'PASS' "$ver（$env:JAVA_HOME）" }
    else { Add-Result 'JDK' 'FAIL' "JAVA_HOME 下不是 JDK 21：$ver" }
    $pathJava = Get-Command java -ErrorAction SilentlyContinue | Select-Object -First 1
    if ($pathJava -and -not $pathJava.Source.StartsWith($env:JAVA_HOME, [StringComparison]::OrdinalIgnoreCase)) {
        Add-Result 'PATH 中的 java' 'WARN' "首个 java 为 $($pathJava.Source)，不要直接调用 java；Maven Wrapper 按 JAVA_HOME 运行，dev-env.ps1 会把 JDK 21 置前"
    }
}

# Node（Vite 8 要求 ^20.19.0 或 >=22.12.0；本机基线 24.16.0）
$node = Get-Command node -ErrorAction SilentlyContinue
if (-not $node) { Add-Result 'Node.js' 'FAIL' '未找到 node' }
else {
    $nv = [version]((node -v).TrimStart('v'))
    $ok = ($nv.Major -eq 20 -and $nv -ge [version]'20.19.0') -or ($nv -ge [version]'22.12.0')
    Add-Result 'Node.js' ($ok ? 'PASS' : 'FAIL') "v$nv$($ok ? '' : '（Vite 8 要求 ^20.19.0 或 >=22.12.0）')"
    Add-Result 'npm' 'PASS' "$(npm -v 2>$null)"
}

# Docker 与 Compose
docker info *> $null
if ($LASTEXITCODE -ne 0) { Add-Result 'Docker' 'FAIL' 'Docker 未运行，请启动 Docker Desktop' }
else {
    Add-Result 'Docker' 'PASS' "Server $(docker version --format '{{.Server.Version}}' 2>$null)"
    Add-Result 'Docker Compose' 'PASS' "$(docker compose version --short 2>$null)"
    foreach ($img in 'mysql:8.0', 'redis:7') {
        $has = docker images -q $img 2>$null
        Add-Result "镜像 $img" ($has ? 'PASS' : 'WARN') ($has ? '已在本地' : '本地没有，db-up 首次运行时会拉取')
    }
}

# 端口：8080 后端、5173 Vite、MySQL/Redis（取 .env，未生成时取模板默认值）
$envSource = (Test-Path -LiteralPath $EnvFile) ? $EnvFile : $EnvExample
$envMap = Read-DotEnv $envSource
$ours = @(docker ps --filter 'label=com.docker.compose.project=sems-v1' --format '{{.Ports}}' 2>$null) -join ' '
$ports = [ordered]@{ '后端' = 8080; 'Vite' = 5173; 'MySQL' = [int]$envMap.MYSQL_PORT; 'Redis' = [int]$envMap.REDIS_PORT }
foreach ($name in $ports.Keys) {
    $p = $ports[$name]
    if (Test-PortFree $p) { Add-Result "端口 $p（$name）" 'PASS' '空闲' }
    elseif ($ours -match "127\.0\.0\.1:$p->") { Add-Result "端口 $p（$name）" 'PASS' '由本项目容器 sems-v1 占用' }
    else {
        $pids = (Get-NetTCPConnection -State Listen -LocalPort $p -ErrorAction SilentlyContinue).OwningProcess | Sort-Object -Unique
        $procs = ($pids | ForEach-Object {
            $proc = Get-Process -Id $_ -ErrorAction SilentlyContinue
            if ($proc) { "$($proc.ProcessName) (PID $_，$($proc.Path))" } else { "PID $_" }
        }) -join '; '
        Add-Result "端口 $p（$name）" 'FAIL' "被其他进程占用：$procs"
    }
}

# 旧版 0.1.3 容器（不影响本项目，仅提示）
$legacy = @(docker ps --filter 'label=com.docker.compose.project=sems-local' --format '{{.Names}}' 2>$null)
if ($legacy.Count -gt 0) {
    Add-Result '旧版容器' 'WARN' "旧版 0.1.3 的 $($legacy -join '、') 正在运行（占用 3306/6379，restart=unless-stopped），与本项目不冲突；不需要时可在旧项目目录执行 docker compose stop"
}

# .env
if (Test-Path -LiteralPath $EnvFile) { Add-Result '.env' 'PASS' 'deploy/docker/.env 已生成' }
else { Add-Result '.env' 'WARN' '尚未生成，运行 .\scripts\db-up.ps1 时自动生成' }

$results | Format-Table -AutoSize -Wrap | Out-String -Width 200 | Write-Host
$fail = @($results | Where-Object 结果 -eq 'FAIL').Count
if ($fail -gt 0) { Write-Host "有 $fail 项 FAIL" -ForegroundColor Red; exit 1 }
Write-Host '环境检查通过' -ForegroundColor Green
