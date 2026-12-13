# 打包发行版：dist\LiquidGlass-WPS-v1.0.0.zip
param([string]$Version = '1.0.0')
$ErrorActionPreference = 'Stop'
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
$root = Split-Path -Parent $here
$dist = Join-Path $root 'dist'
New-Item -ItemType Directory -Force -Path $dist | Out-Null

$zip = Join-Path $dist ("LiquidGlass-WPS-v" + $Version + ".zip")
if (Test-Path $zip) { Remove-Item $zip -Force }

$items = @('plugin', 'tools', 'docs', 'README.md', '使用说明.md', 'LICENSE', 'NOTICE.md',
           '.gitignore', '.github', '安装液态玻璃插件.bat', '卸载液态玻璃插件.bat') |
         Where-Object { Test-Path (Join-Path $root $_) } |
         ForEach-Object { Join-Path $root $_ }

Compress-Archive -Path $items -DestinationPath $zip -CompressionLevel Optimal

$hash = (Get-FileHash $zip -Algorithm SHA256).Hash
$size = [math]::Round((Get-Item $zip).Length / 1KB, 1)
"LiquidGlass-WPS-v$Version.zip`r`nSHA256: $hash`r`nSize: $size KB`r`nBuilt: $(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')" |
    Set-Content -Path (Join-Path $dist 'SHA256.txt') -Encoding UTF8

Write-Host "[OK] $zip" -ForegroundColor Green
Write-Host "     SHA256: $hash"
Write-Host "     $size KB"
