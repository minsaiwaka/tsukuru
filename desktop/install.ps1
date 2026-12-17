$ErrorActionPreference = 'Stop'
$source = Join-Path $PSScriptRoot 'build\Tsukuru.exe'
$base = Join-Path ([Environment]::GetFolderPath('LocalApplicationData')) 'Programs\Tsukuru'
$startup = [Environment]::GetFolderPath('Startup')
$link = Join-Path $startup 'Tsukuru.lnk'
$target = Join-Path $base 'Tsukuru.exe'
$stamp = (Get-FileHash -LiteralPath $source -Algorithm SHA256).Hash
New-Item -ItemType Directory -Path $base -Force | Out-Null
if ((Get-Item -LiteralPath $base).Attributes -band [IO.FileAttributes]::ReparsePoint) {throw 'Unexpected program directory link'}
$shell = New-Object -ComObject WScript.Shell
if (Test-Path -LiteralPath $link) {
    if ($shell.CreateShortcut($link).TargetPath -ne $target) {throw 'An unrelated login shortcut already exists'}
}
if (Test-Path -LiteralPath $target) {
    if ((Get-Item -LiteralPath $target).VersionInfo.ProductName -ne 'Tsukuru') {throw 'An unrelated program already exists'}
}
Copy-Item -LiteralPath $source -Destination $target -Force
if ((Get-FileHash -LiteralPath $target).Hash -ne $stamp) {throw 'Installed binary hash mismatch'}
$entry = $shell.CreateShortcut($link)
$entry.TargetPath = $target
$entry.WorkingDirectory = $base
$entry.IconLocation = "$target,0"
$entry.WindowStyle = 1
$entry.Arguments = ''
$entry.Description = 'Tsukuru - RPG Maker'
$entry.Save()
$check = $shell.CreateShortcut($link)
if ($check.TargetPath -ne $target -or $check.Arguments -or $check.WindowStyle -ne 1) {throw 'Unexpected login shortcut'}
$approved = Get-ItemProperty -LiteralPath 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\StartupFolder' -ErrorAction SilentlyContinue
$disabled = $approved.'Tsukuru.lnk'
if ($disabled -and ($disabled[0] -in @(3,7))) {throw 'Windows has disabled this startup shortcut'}
Write-Output "Windows current user login shortcut verified $link"
Write-Output "Executable $target"
Write-Output "SHA256 $stamp"
Write-Output "Startup settings do not include credentials or password bypass."

