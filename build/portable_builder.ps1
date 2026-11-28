# ==================================
# PC_Components_Ranker Portable Builder
# ==================================

$ErrorActionPreference = "Stop"

$APP_NAME = "PC_Components_Ranker"

$SCRIPT_DIR = Split-Path -Parent $MyInvocation.MyCommand.Path
$ROOT = Split-Path -Parent $SCRIPT_DIR
Set-Location $ROOT

$IGNORE_FILE = Join-Path $SCRIPT_DIR ".installer.ignore"
$DIST_DIR = Join-Path $ROOT "dist\$APP_NAME"
$TEMP_DIR = Join-Path $env:TEMP "$APP_NAME-build"

Write-Host "Building $APP_NAME package..." -ForegroundColor Cyan

if (Test-Path $DIST_DIR) { Remove-Item $DIST_DIR -Recurse -Force }
if (Test-Path $TEMP_DIR) { Remove-Item $TEMP_DIR -Recurse -Force }

New-Item -ItemType Directory -Path $DIST_DIR -Force | Out-Null
New-Item -ItemType Directory -Path $TEMP_DIR -Force | Out-Null

$ignoreRules = @()
if (Test-Path $IGNORE_FILE) {
    $ignoreRules = Get-Content $IGNORE_FILE | Where-Object {
        $_.Trim() -ne "" -and -not $_.Trim().StartsWith("#")
    }
}

$ignoreRules += @(
    "build",
    ".installer.ignore",
    "portable_builder.ps1",
    "installer.ps1",
    "dist",
    ".git",
    ".gitignore",
    "$APP_NAME.bin",
    "$APP_NAME.zip"
)

function Is-Ignored {
    param([string]$RelativePath)
    $RelativePath = $RelativePath.Replace("/", "\")
    foreach ($rule in $ignoreRules) {
        $rule = $rule.Trim().Replace("/", "\").TrimEnd("\")
        if ($RelativePath -like $rule -or
            $RelativePath -like "$rule\*" -or
            $RelativePath -like "*\$rule" -or
            $RelativePath -like "*\$rule\*") {
            return $true
        }
    }
    return $false
}

Write-Host "Collecting files..."
Get-ChildItem $ROOT -Recurse -File | ForEach-Object {
    $relative = $_.FullName.Substring($ROOT.Length).TrimStart("\")
    if (Is-Ignored $relative) {
        Write-Host "Ignored: $relative" -ForegroundColor DarkGray
        return
    }
    $destination = Join-Path $TEMP_DIR $relative
    $destinationFolder = Split-Path $destination -Parent
    if (!(Test-Path $destinationFolder)) {
        New-Item -ItemType Directory -Path $destinationFolder -Force | Out-Null
    }
    Copy-Item $_.FullName $destination -Force
    Write-Host "Added: $relative"
}

$ZIP_FILE = Join-Path $DIST_DIR "$APP_NAME.zip"
Compress-Archive -Path "$TEMP_DIR\*" -DestinationPath $ZIP_FILE -CompressionLevel Optimal
Rename-Item $ZIP_FILE "$APP_NAME.bin"

Copy-Item (Join-Path $SCRIPT_DIR "installer.ps1") (Join-Path $DIST_DIR "installer.ps1") -Force
Remove-Item $TEMP_DIR -Recurse -Force

Write-Host ""
Write-Host "Build completed!" -ForegroundColor Green
Write-Host "Output: $DIST_DIR"
Write-Host "  installer.ps1"
Write-Host "  $APP_NAME.bin"
