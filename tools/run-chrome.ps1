param([string]$BackendUrl='', [ValidateRange(1024,65535)][int]$WebPort=8080)
$ErrorActionPreference='Stop'
Set-StrictMode -Version Latest
$root=Split-Path -Parent $PSScriptRoot
try {
 if(-not $BackendUrl){
  $saved=Join-Path $root 'GREETSYNC_DEPLOYMENT.json'
  if(Test-Path -LiteralPath $saved){$settings=Get-Content -LiteralPath $saved -Raw|ConvertFrom-Json;if($settings.PSObject.Properties.Name -contains 'backendUrl'){$BackendUrl=[string]$settings.backendUrl}}
 }
 if(-not $BackendUrl){
  $defaults=Get-Content -LiteralPath (Join-Path $root 'mobile\lib\core\backend_defaults.dart') -Raw
  if($defaults -match "defaultApiBaseUrl\s*=\s*'([^']+)'"){$BackendUrl=$Matches[1]}
 }
 if(-not $BackendUrl){throw 'Backend URL is missing. Run: RUN_CHROME.cmd https://YOUR-BACKEND.onrender.com'}
 $uri=$null
 if(-not [Uri]::TryCreate($BackendUrl,[UriKind]::Absolute,[ref]$uri)){throw 'Enter a valid HTTPS backend origin.'}
 if($uri.Scheme -ne 'https' -or $uri.UserInfo -or $uri.Query -or $uri.Fragment -or $uri.AbsolutePath -ne '/'){throw 'Use the HTTPS backend origin without /api, login path, query or fragment.'}
 $BackendUrl=$uri.GetLeftPart([UriPartial]::Authority)
 if(-not(Get-Command flutter -ErrorAction SilentlyContinue)){throw 'Flutter is not on PATH. Add the Flutter bin folder and reopen Command Prompt.'}
 [Net.ServicePointManager]::SecurityProtocol=[Net.SecurityProtocolType]::Tls12
 Write-Host "[CHECK] Backend: $BackendUrl"
 Write-Host '[CHECK] Waiting for backend health (a sleeping free instance can take time)...'
 $health=Invoke-WebRequest -UseBasicParsing -Uri "$BackendUrl/api/health" -TimeoutSec 150
 if($health.StatusCode -ne 200){throw 'Backend health failed. Check Render logs and database availability.'}
 Write-Host '[CHECK] Browser API permissions...'
 $origin="http://localhost:$WebPort"
 $preflight=Invoke-WebRequest -UseBasicParsing -Method Options -Uri "$BackendUrl/api/auth/login" -TimeoutSec 30 -Headers @{'Origin'=$origin;'Access-Control-Request-Method'='POST';'Access-Control-Request-Headers'='content-type,authorization'}
 if($preflight.Headers['Access-Control-Allow-Origin'] -ne $origin){throw 'Backend CORS update is not deployed or local web access is disabled. Run RUN_PRODUCTION_SETUP.cmd first, then retry.'}
 Write-Host "[OK] Starting Chrome on $origin with the configured HTTPS backend."
 & node (Join-Path $root 'tools\verify-more-menu.mjs')
 if($LASTEXITCODE -ne 0){throw 'The More menu source verification failed.'}
 Push-Location (Join-Path $root 'mobile')
 try {
  & flutter clean
  if($LASTEXITCODE -ne 0){throw 'Flutter clean failed.'}
  & flutter pub get
  if($LASTEXITCODE -ne 0){throw 'Flutter dependency setup failed.'}
  & flutter run -d chrome --web-port=$WebPort "--dart-define=API_BASE_URL=$BackendUrl"
  if($LASTEXITCODE -ne 0){throw 'Flutter Chrome run failed. Read the first Flutter error above.'}
 }finally{Pop-Location}
 exit 0
}catch{Write-Host ('[ERROR] '+$_.Exception.Message);exit 1}
