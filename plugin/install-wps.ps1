# Liquid Glass for WPS - install / uninstall
# 用法：
#   powershell -ExecutionPolicy RemoteSigned -File plugin\install-wps.ps1
#   powershell -ExecutionPolicy RemoteSigned -File plugin\install-wps.ps1 -Uninstall
param([switch]$Uninstall)

$ErrorActionPreference = 'Stop'
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
$root = Split-Path -Parent $here
$srcApp = Join-Path $here 'app'
$srcAddon = Join-Path $here 'addon'

$appDst = Join-Path $env:APPDATA 'LiquidGlass\app'
$jsRoot = Join-Path $env:APPDATA 'kingsoft\wps\jsaddons'
$addonDst = Join-Path $jsRoot 'LiquidGlass_1.0.0'
$publish = Join-Path $jsRoot 'publish.xml'

if (Get-Process wps -ErrorAction SilentlyContinue) {
    Write-Host '[!] 请先关闭所有 WPS 窗口（含右下角托盘），再运行本脚本。' -ForegroundColor Yellow
    exit 1
}

function Remove-Registration {
    if (-not (Test-Path $publish)) { return }
    $lines = @(Get-Content -LiteralPath $publish -Encoding UTF8 | Where-Object { $_ -notmatch 'name="LiquidGlass"' })
    [IO.File]::WriteAllLines($publish, $lines, (New-Object System.Text.UTF8Encoding($false)))
}

if ($Uninstall) {
    Write-Host '正在卸载 Liquid Glass ...' -ForegroundColor Cyan
    Remove-Registration
    if (Test-Path $addonDst) { Remove-Item $addonDst -Recurse -Force; Write-Host "[OK] 已删除 $addonDst" }
    if (Test-Path $appDst)   { Remove-Item $appDst   -Recurse -Force; Write-Host "[OK] 已删除 $appDst" }
    $appParent = Split-Path -Parent $appDst
    if (Test-Path $appParent) {
        $rest = @(Get-ChildItem -LiteralPath $appParent -Force -ErrorAction SilentlyContinue)
        if ($rest.Count -eq 0) { Remove-Item $appParent -Force; Write-Host "[OK] 已删除空目录 $appParent" }
    }
    Write-Host '[OK] 卸载完成，重启 WPS 生效。' -ForegroundColor Green
    exit 0
}

if (-not (Test-Path $srcApp) -or -not (Test-Path $srcAddon)) {
    Write-Host '[X] 安装包不完整：缺少 plugin\app 或 plugin\addon' -ForegroundColor Red
    exit 1
}

Write-Host '正在安装 Liquid Glass ...' -ForegroundColor Cyan

# 1) 渲染与业务代码
if (Test-Path $appDst) { Remove-Item $appDst -Recurse -Force }
New-Item -ItemType Directory -Force -Path $appDst | Out-Null
Copy-Item (Join-Path $srcApp '*') $appDst -Recurse -Force
Write-Host "[OK] $appDst"

# 2) 加载项外壳
if (Test-Path $addonDst) { Remove-Item $addonDst -Recurse -Force }
New-Item -ItemType Directory -Force -Path $addonDst | Out-Null
Copy-Item (Join-Path $srcAddon '*') $addonDst -Recurse -Force
Write-Host "[OK] $addonDst"

# 把真实程序目录写进引导脚本（换用户名/换机器也能用）
$appUrl = 'file:///' + (($appDst -replace '\\', '/').TrimEnd('/')) + '/'
$appUrl = [System.Uri]::EscapeUriString($appUrl)
foreach ($rel in @('js\main.js', 'panel.html')) {
    $fp = Join-Path $addonDst $rel
    if (Test-Path $fp) {
        $txt = [IO.File]::ReadAllText($fp, [Text.Encoding]::UTF8)
        if ($txt.Contains('__LG_APP__')) {
            $txt = $txt.Replace('__LG_APP__', $appUrl)
            [IO.File]::WriteAllText($fp, $txt, (New-Object System.Text.UTF8Encoding($false)))
        }
    }
}
Write-Host "[OK] 已写入程序目录：$appUrl"

# 3) publish.xml 注册项（不带 debug 属性 => 不显示「打开JS调试器」）
$url = 'file:///' + (($addonDst -replace '\\', '/').TrimEnd('/')) + '/'
$entry = '<jsplugin name="LiquidGlass" type="wpp" version="1.0.0" url="' + $url + '" enable="enable_dev" install="" versionUrl=""/>'

$lines = @()
if (Test-Path $publish) {
    $lines = @(Get-Content -LiteralPath $publish -Encoding UTF8 | Where-Object { $_ -notmatch 'name="LiquidGlass"' })
} else {
    New-Item -ItemType Directory -Force -Path $jsRoot | Out-Null
    $lines = @('<?xml version="1.0" encoding="UTF-8"?>', '<jsplugins>', '</jsplugins>')
}
if (-not ($lines -match '<jsplugins')) {
    $lines = @('<?xml version="1.0" encoding="UTF-8"?>', '<jsplugins>') + $lines + @('</jsplugins>')
}
$idx = -1
for ($i = 0; $i -lt $lines.Count; $i++) { if ($lines[$i] -match '</jsplugins>') { $idx = $i; break } }
if ($idx -lt 0) {
    $lines += $entry
} else {
    $lines = @($lines[0..($idx - 1)]) + @($entry) + @($lines[$idx..($lines.Count - 1)])
}
[IO.File]::WriteAllLines($publish, $lines, (New-Object System.Text.UTF8Encoding($false)))
Write-Host "[OK] $publish"

Write-Host ''
Write-Host '[OK] 安装完成。启动 WPS，功能区会出现「液态玻璃」选项卡。' -ForegroundColor Green
