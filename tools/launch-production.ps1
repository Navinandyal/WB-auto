param([switch]$SkipRenderDeploy,[switch]$SkipApkBuild,[switch]$CheckOnly)
$ErrorActionPreference='Stop'
Set-StrictMode -Version Latest
$root=Split-Path -Parent $PSScriptRoot
Set-Location -LiteralPath $root
$transcribing=$false
$code=1
try {
  $log=Join-Path $root ('production-setup-'+(Get-Date -Format 'yyyyMMdd-HHmmss')+'.log')
  try { Start-Transcript -LiteralPath $log -Force | Out-Null; $transcribing=$true }
  catch { Write-Host '[INFO] Log file could not be created; output will still be shown.' }
  Write-Host ('Project: '+$root)
  if($transcribing){ Write-Host ('Log: '+$log) }
  $required=@('SETUP_PRODUCTION_AND_BUILD.ps1','tools/deploy-production.mjs','tools/deploy-config.mjs','tools/database-transfer.mjs','tools/production-native.ps1','GREETSYNC_DEPLOYMENT.json','package.json','package-lock.json')
  foreach($name in $required){
    $file=Join-Path $root $name
    if(-not(Test-Path -LiteralPath $file -PathType Leaf)){throw ('Required file is missing: '+$name+'. Extract the complete project ZIP.')}
    if((Get-Item -LiteralPath $file).Length -eq 0){throw ('Required file is empty: '+$name+'. Replace it from the complete project ZIP.')}
  }
  foreach($name in @('SETUP_PRODUCTION_AND_BUILD.ps1','tools/production-native.ps1')){
    $tokens=$null; $parseErrors=$null
    [void][System.Management.Automation.Language.Parser]::ParseFile((Join-Path $root $name),[ref]$tokens,[ref]$parseErrors)
    if($parseErrors.Count -gt 0){throw ('PowerShell syntax is invalid in '+$name+'. Replace it from the complete project ZIP.')}
  }
  foreach($tool in @('node.exe','npm.cmd','git.exe')){
    if(-not(Get-Command $tool -ErrorAction SilentlyContinue)){throw ('Missing command: '+$tool+'. Install it and reopen Command Prompt.')}
  }
  if($CheckOnly){
    Write-Host '[OK] Launcher, required files and command availability checked. No deploy, database restore or APK build was started.'
    $code=0
  }else{
    $shell=Join-Path $PSHOME 'powershell.exe'
    if(-not(Test-Path -LiteralPath $shell)){throw 'Run this launcher with Windows PowerShell on your Windows development computer.'}
    $arguments=@('-NoLogo','-NoProfile','-ExecutionPolicy','Bypass','-File',(Join-Path $root 'SETUP_PRODUCTION_AND_BUILD.ps1'))
    if($SkipRenderDeploy){$arguments+='-SkipRenderDeploy'}
    if($SkipApkBuild){$arguments+='-SkipApkBuild'}
    $previous=$ErrorActionPreference
    try { $ErrorActionPreference='Continue'; & $shell @arguments; $code=$LASTEXITCODE }
    finally { $ErrorActionPreference=$previous }
    if($code -ne 0){Write-Host ('[ERROR] Production setup returned '+$code+'. See the first error above.')}
  }
}catch{
  Write-Host ('[ERROR] '+$_.Exception.Message)
  $code=1
}finally{
  if($transcribing){ Stop-Transcript | Out-Null; Write-Host ('Saved log: '+$log) }
}
exit $code
