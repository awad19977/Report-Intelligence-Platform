[CmdletBinding()]
param(
    [Parameter(Mandatory)][string]$ConfigPath,
    [string]$NodePath = (Get-Command node.exe -ErrorAction Stop).Source,
    [string]$ServerEntry = (Join-Path $PSScriptRoot '..\dist\index.js'),
    [string]$InstallDirectory = (Join-Path $env:ProgramData 'ReportIntelligence\Service'),
    [switch]$BuildOnly
)
$ErrorActionPreference = 'Stop'
$taskConfig = (Resolve-Path -LiteralPath $ConfigPath).Path
$taskNode = (Resolve-Path -LiteralPath $NodePath).Path
$taskEntry = (Resolve-Path -LiteralPath $ServerEntry).Path
$taskInstall = [IO.Path]::GetFullPath($InstallDirectory)
$taskSettings = Get-Content -LiteralPath $taskConfig -Raw | ConvertFrom-Json
if (!$taskSettings.tokenFile -or !$taskSettings.tlsCertFile -or !$taskSettings.tlsKeyFile -or !$taskSettings.allowedReportRoots) {
    throw 'Service config must explicitly provide tokenFile, tlsCertFile, tlsKeyFile and allowedReportRoots'
}
foreach ($taskPath in @($taskConfig,$taskNode,$taskEntry,$taskInstall)) { if ($taskPath.Contains('"')) { throw 'Paths must not contain quotes' } }
if (!$BuildOnly) {
    $taskIdentity = [Security.Principal.WindowsIdentity]::GetCurrent()
    if (!(New-Object Security.Principal.WindowsPrincipal($taskIdentity)).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) { throw 'Service installation requires an elevated PowerShell session' }
    if (Get-Service -Name ReportIntelligence -ErrorAction SilentlyContinue) { throw 'Service already exists; stop and review it before replacing its files' }
}
New-Item -ItemType Directory -Path $taskInstall -Force | Out-Null
$taskExe = Join-Path $taskInstall 'RipService.exe'
if (Test-Path -LiteralPath $taskExe) { throw 'RipService.exe already exists; select a new build/install directory' }
$taskCompiler = Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
& $taskCompiler /nologo /target:exe ('/out:' + $taskExe) /reference:System.ServiceProcess.dll (Join-Path $PSScriptRoot 'RipService.cs')
if ($LASTEXITCODE -ne 0) { throw 'Service host compilation failed' }
if ($BuildOnly) { Write-Output $taskExe; return }
# NetworkService gets report-read and log access only where explicitly granted by the operator.
# Protect executable/config/credential locations from modification by ordinary users.
& icacls.exe $taskInstall /inheritance:r /grant:r '*S-1-5-18:(OI)(CI)F' '*S-1-5-32-544:(OI)(CI)F' '*S-1-5-20:(OI)(CI)RX' | Out-Null
if ($LASTEXITCODE -ne 0) { throw 'Could not protect service directory' }
$taskLogs = Join-Path $taskInstall 'logs'
New-Item -ItemType Directory -Path $taskLogs -Force | Out-Null
& icacls.exe $taskLogs /grant:r '*S-1-5-20:(OI)(CI)M' | Out-Null
if ($LASTEXITCODE -ne 0) { throw 'Could not grant service log access' }
$taskImagePath = '"' + $taskExe + '" "' + $taskNode + '" "' + $taskEntry + '" "' + $taskConfig + '"'
& sc.exe create ReportIntelligence binPath= $taskImagePath start= auto obj= 'NT AUTHORITY\NetworkService' DisplayName= 'Report Intelligence MCP'
if ($LASTEXITCODE -ne 0) { throw 'Service registration failed' }
& sc.exe description ReportIntelligence 'Authenticated HTTPS Crystal Reports MCP host'
Write-Output 'Service installed and stopped. Grant NetworkService read access to config, token, TLS key and report roots, then use Start-Service ReportIntelligence.'
