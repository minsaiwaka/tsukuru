$ErrorActionPreference='Stop'
[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false)
$settings=[Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($env:TSUKURU_RGSS)) | ConvertFrom-Json
Add-Type -TypeDefinition ([IO.File]::ReadAllText((Join-Path $PSScriptRoot 'RgssEditor.cs'))) -ReferencedAssemblies System.Drawing,System.Management
try {
 [RgssEditor]::Run($settings.editor,$settings.root,$settings.marker,$settings.op,$settings.title,$settings.log,$settings.nonce)
} catch {
 [Console]::Error.WriteLine($_.Exception.GetBaseException().Message)
 exit 1
}
