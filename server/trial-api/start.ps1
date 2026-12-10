# Starts the trial API.
# First run asks for the two passwords, then remembers them for this Windows user only
# (encrypted by Windows, saved outside the project). Run with -Reset to enter them again.
# Run from the project folder:  .\server\trial-api\start.ps1
param([switch]$Reset)

$saveFile = Join-Path $env:USERPROFILE ".maintenance-system-secrets.xml"
if ($Reset -and (Test-Path $saveFile)) { Remove-Item $saveFile }

function ConvertTo-Plain($secure) {
  (New-Object System.Net.NetworkCredential('', $secure)).Password
}

if (Test-Path $saveFile) {
  $saved = Import-Clixml $saveFile
} else {
  $db = Read-Host "DB password (MySQL user maintenance_app_dev)" -AsSecureString
  while ($true) {
    $first = Read-Host "New superadmin password (12+ characters)" -AsSecureString
    $second = Read-Host "Type it again" -AsSecureString
    if ((ConvertTo-Plain $first).Length -lt 12) { Write-Host "Too short, use at least 12 characters." }
    elseif ((ConvertTo-Plain $first) -cne (ConvertTo-Plain $second)) { Write-Host "The two entries differ." }
    else { break }
  }
  $saved = @{ Db = $db; Superadmin = $first }
  $saved | Export-Clixml $saveFile
  Write-Host "Saved. Next time no typing is needed (use -Reset to change)."
}

$env:MAINTENANCE_DB_PASSWORD = ConvertTo-Plain $saved.Db
$env:MAINTENANCE_SUPERADMIN_PASSWORD = ConvertTo-Plain $saved.Superadmin
# Internal token for the API; a new one each start, nobody needs to type it.
$env:MAINTENANCE_TRIAL_ADMIN_TOKEN = [guid]::NewGuid().ToString("N") + [guid]::NewGuid().ToString("N")

node "$PSScriptRoot\server.mjs"
