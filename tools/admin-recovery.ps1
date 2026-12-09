$ErrorActionPreference='Stop'
Set-Location -LiteralPath (Split-Path -Parent $PSScriptRoot)
Write-Host 'GreetSync - Local administrator password recovery'
Write-Host 'This uses your saved private database access. It does not create or reset business users.'
$first=Read-Host 'New administrator password (12-256 characters)' -AsSecureString
$second=Read-Host 'Confirm administrator password' -AsSecureString
$a=[IntPtr]::Zero; $b=[IntPtr]::Zero; $result=1
try {
 $a=[Runtime.InteropServices.Marshal]::SecureStringToBSTR($first)
 $b=[Runtime.InteropServices.Marshal]::SecureStringToBSTR($second)
 $plain=[Runtime.InteropServices.Marshal]::PtrToStringBSTR($a)
 if($plain -cne [Runtime.InteropServices.Marshal]::PtrToStringBSTR($b)){throw 'Passwords do not match.'}
 if($plain.Length -lt 12 -or $plain.Length -gt 256){throw 'Password must be 12-256 characters.'}
 $env:GREETSYNC_RECOVERY_PASSWORD=$plain
 & node --import tsx (Join-Path $PSScriptRoot 'recover-admin.mjs')
 $result=$LASTEXITCODE
}finally{
 Remove-Item Env:\GREETSYNC_RECOVERY_PASSWORD -ErrorAction SilentlyContinue
 $plain=$null
 if($a -ne [IntPtr]::Zero){[Runtime.InteropServices.Marshal]::ZeroFreeBSTR($a)}
 if($b -ne [IntPtr]::Zero){[Runtime.InteropServices.Marshal]::ZeroFreeBSTR($b)}
}
exit $result
