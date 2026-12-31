param(
  [string]$CharacterId = 'tieu_dat',
  [switch]$SkipBrowser
)

$ErrorActionPreference = 'Stop'
$projectRoot = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$encodedId = [Uri]::EscapeDataString($CharacterId)
$previewUrl = "http://127.0.0.1:3000/2d-walk-engine/?id=$encodedId"

function Test-WalkEngine {
  try {
    $response = Invoke-WebRequest -Uri 'http://127.0.0.1:3000/2d-walk-engine/' -UseBasicParsing -TimeoutSec 2
    return $response.StatusCode -eq 200 -and $response.Content.Contains('2d-walk-engine')
  }
  catch {
    return $false
  }
}

if (-not (Test-WalkEngine)) {
  $nodeCommand = Get-Command node.exe -ErrorAction Stop
  Start-Process -FilePath $nodeCommand.Source `
    -ArgumentList @('2d-walk-engine/serve.mjs') `
    -WorkingDirectory $projectRoot `
    -WindowStyle Hidden

  $engineReady = $false
  for ($attempt = 0; $attempt -lt 40; $attempt++) {
    if (Test-WalkEngine) {
      $engineReady = $true
      break
    }
    Start-Sleep -Milliseconds 250
  }

  if (-not $engineReady) {
    throw 'Không khởi động được preview. Hãy kiểm tra Node.js và cổng 3000.'
  }
}

if (-not $SkipBrowser) {
  Start-Process -FilePath $previewUrl
}

Write-Output "2d-walk-engine preview: $previewUrl"
