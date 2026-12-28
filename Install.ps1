# Convenience shortcut only: no plugin installation, downloads, services or trust changes.
$ErrorActionPreference = 'Stop'
$exe = Join-Path $PSScriptRoot 'Tide.exe'
if (!(Test-Path -LiteralPath $exe -PathType Leaf)) {throw 'Extract the Windows release first.'}
$desktop = [Environment]::GetFolderPath('DesktopDirectory')
$link = Join-Path $desktop 'Tide.lnk'
if (Test-Path -LiteralPath $link) {Write-Host 'Existing Tide shortcut unchanged. Run Tide.exe from this folder.'; exit 0}
$shell = New-Object -ComObject WScript.Shell
$shortcut=$shell.CreateShortcut($link)
$shortcut.TargetPath=$exe
$shortcut.WorkingDirectory=$PSScriptRoot
$shortcut.IconLocation="$exe,0"
$shortcut.Description='Tide | Orca + openSkydive'
$shortcut.Save()
Write-Host 'Open Tide from the desktop. Keep the extracted folder in place. The Orca plugin is optional and not installed.'
