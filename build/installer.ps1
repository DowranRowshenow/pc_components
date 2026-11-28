# ==================================
# PC_Components_Ranker Installer
# ==================================

$ErrorActionPreference = "Stop"

$APP_NAME = "PC_Components_Ranker"

$INSTALL_DIR = Join-Path $env:LOCALAPPDATA "Programs\$APP_NAME"
$ARCHIVE = Join-Path $PSScriptRoot "$APP_NAME.bin"

Write-Host ""
Write-Host "Installing $APP_NAME..." -ForegroundColor Cyan
Write-Host ""

if (!(Test-Path $ARCHIVE)) {
    Write-Host "ERROR: Package not found: $ARCHIVE" -ForegroundColor Red
    exit 1
}

if (Test-Path $INSTALL_DIR) {
    Write-Host "Removing previous installation..."
    Remove-Item $INSTALL_DIR -Recurse -Force
}

New-Item -ItemType Directory -Path $INSTALL_DIR -Force | Out-Null

Write-Host "Extracting files..."
Unblock-File $ARCHIVE -ErrorAction SilentlyContinue
Add-Type -AssemblyName System.IO.Compression.FileSystem
[System.IO.Compression.ZipFile]::ExtractToDirectory($ARCHIVE, $INSTALL_DIR)
Write-Host "Files extracted successfully." -ForegroundColor Green

$target = Join-Path $INSTALL_DIR "launch_webview.bat"
if (!(Test-Path $target)) {
    Write-Host "ERROR: launch_webview.bat not found: $target" -ForegroundColor Red
    exit 1
}

$iconFile = Get-ChildItem -Path $INSTALL_DIR -Filter "logo.ico" -Recurse -ErrorAction SilentlyContinue | Select-Object -First 1
$icon = if ($iconFile) { $iconFile.FullName } else { "$env:SystemRoot\System32\shell32.dll" }

function Create-AppShortcut {
    param([string]$ShortcutPath)
    $shell = New-Object -ComObject WScript.Shell
    $shortcut = $shell.CreateShortcut($ShortcutPath)
    $shortcut.TargetPath = $target
    $shortcut.WorkingDirectory = $INSTALL_DIR
    $shortcut.IconLocation = "$icon,0"
    $shortcut.Save()
}

try {
    $desktopShortcut = Join-Path ([Environment]::GetFolderPath("Desktop")) "$APP_NAME.lnk"
    Create-AppShortcut $desktopShortcut
    Write-Host "Desktop shortcut created: $desktopShortcut"
} catch {
    Write-Host "Desktop shortcut failed: $($_.Exception.Message)" -ForegroundColor Yellow
}

try {
    $startMenuFolder = Join-Path $env:APPDATA "Microsoft\Windows\Start Menu\Programs\User"
    if (!(Test-Path $startMenuFolder)) {
        New-Item -ItemType Directory -Path $startMenuFolder -Force | Out-Null
    }
    $startShortcut = Join-Path $startMenuFolder "$APP_NAME.lnk"
    Create-AppShortcut $startShortcut
    Write-Host "Start Menu shortcut created: $startShortcut"
} catch {
    Write-Host "Start Menu shortcut failed: $($_.Exception.Message)" -ForegroundColor Yellow
}

try { Start-Process ie4uinit.exe -ArgumentList "-show" -WindowStyle Hidden } catch {}

Write-Host ""
Write-Host "Installation complete!" -ForegroundColor Green
Write-Host "Installed to: $INSTALL_DIR"
