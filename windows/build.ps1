$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
Push-Location $root
try {
  $net = Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319'
  $refs = 'WindowsBase','PresentationCore','PresentationFramework' | ForEach-Object { '/reference:' + (Join-Path $net ('WPF\' + $_ + '.dll')) }
  New-Item -Path 'artifacts' -ItemType Directory -Force | Out-Null
  & (Join-Path $net 'csc.exe') /nologo /target:winexe /platform:x64 /optimize+ /codepage:65001 /out:artifacts\Tide.exe /win32icon:windows\Tide.ico /resource:windows\Shell.xaml,Shell.xaml /resource:windows\Tide.ico,Tide.ico /resource:windows\Desk.xaml,Desk.xaml /reference:System.Xaml.dll /reference:System.Web.Extensions.dll $refs windows\Tide.cs windows\Desk.cs
  if ($LASTEXITCODE -ne 0) { throw 'Compilation failed.' }
} finally { Pop-Location }
