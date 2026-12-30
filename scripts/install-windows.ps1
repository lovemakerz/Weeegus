# Installation utilisateur Windows de Weeegus Launcher — édition Rust (sans administrateur).
# Usage : powershell -ExecutionPolicy Bypass -File scripts\install-windows.ps1
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$src = Join-Path $root 'bin\weeegus.exe'
if (-not (Test-Path $src)) {
  $candidate = Join-Path $root 'target\release\weeegus.exe'
  if (Test-Path $candidate) { $src = $candidate } else { throw "Binaire weeegus.exe introuvable. Compilez avec : cargo build --release" }
}
$installDir = Join-Path $env:LOCALAPPDATA 'Programs\Weeegus'
New-Item -ItemType Directory -Force -Path $installDir | Out-Null
Copy-Item $src (Join-Path $installDir 'weeegus.exe') -Force
$icon = Join-Path $root 'icons\icon.ico'
$shell = New-Object -ComObject WScript.Shell
$startMenu = Join-Path $env:APPDATA 'Microsoft\Windows\Start Menu\Programs'
$shortcut = $shell.CreateShortcut((Join-Path $startMenu 'Weeegus Launcher.lnk'))
$shortcut.TargetPath = Join-Path $installDir 'weeegus.exe'
if (Test-Path $icon) { $shortcut.IconLocation = $icon }
$shortcut.WorkingDirectory = $installDir
$shortcut.Description = 'Weeegus Launcher — édition Rust'
$shortcut.Save()
Write-Host "Weeegus Rust V0.5.30 installé dans $installDir"
Write-Host "Profil et données : $env:LOCALAPPDATA\Weeegus"
Write-Host "Désinstallation : supprimer le dossier $installDir et le raccourci du menu Démarrer (les données restent dans $env:LOCALAPPDATA\Weeegus)."
