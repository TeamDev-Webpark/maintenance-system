# Starts the trial API. Asks for the two values so neither is saved to disk.
# Run from the project folder:  .\server\trial-api\start.ps1

function Read-Secret($prompt) {
  $secure = Read-Host $prompt -AsSecureString
  (New-Object System.Net.NetworkCredential('', $secure)).Password.Trim()
}

$env:MAINTENANCE_DB_PASSWORD = Read-Secret "DB password (MySQL user maintenance_app_dev)"
$token = Read-Secret "Admin token (32+ characters, or press Enter to create a new one)"
if (-not $token) {
  $token = [guid]::NewGuid().ToString("N") + [guid]::NewGuid().ToString("N")
  Write-Host "New admin token (this is the superadmin password, copy it now):"
  Write-Host $token
}
$env:MAINTENANCE_TRIAL_ADMIN_TOKEN = $token

node "$PSScriptRoot\server.mjs"
