[CmdletBinding()]
param([switch]$EnableFaultTestHooks)
$ErrorActionPreference = 'Stop'
$taskRoot = Split-Path $PSScriptRoot -Parent
$taskProject = Join-Path $taskRoot '..\Report-Intelligence-Commercial\workers\crystal-worker\CrystalWorker.csproj'
if (!(Test-Path -LiteralPath $taskProject)) { throw 'The private Crystal worker source is required for this experimental build' }
$taskReferences = @{
    CrystalEnginePath='CrystalDecisions.CrystalReports.Engine'; CrystalSharedPath='CrystalDecisions.Shared'
    CrystalRasClientDocPath='CrystalDecisions.ReportAppServer.ClientDoc'; CrystalRasCommonObjectModelPath='CrystalDecisions.ReportAppServer.CommonObjectModel'
    CrystalRasControllersPath='CrystalDecisions.ReportAppServer.Controllers'; CrystalRasDataDefModelPath='CrystalDecisions.ReportAppServer.DataDefModel'
    CrystalRasReportDefModelPath='CrystalDecisions.ReportAppServer.ReportDefModel'
    CrystalRasXmlSerializePath='CrystalDecisions.ReportAppServer.XmlSerialize'
}
$taskOutput = if ($EnableFaultTestHooks) { 'bin/EditorTests/' } else { 'bin/Editor/' }
$taskArgs = @('build',$taskProject,'-c','Release','--no-restore','-m:1','-nr:false','-p:UseSharedCompilation=false','-p:EnableReportEditing=true',('-p:OutputPath='+$taskOutput))
if ($EnableFaultTestHooks) { $taskArgs += '-p:EnableEditTestHooks=true' }
foreach ($taskReference in $taskReferences.GetEnumerator()) {
    $taskDll = Get-ChildItem -LiteralPath (Join-Path $env:WINDIR 'assembly') -Filter ($taskReference.Value+'.dll') -Recurse |
        Where-Object FullName -Match '13\.0\.2000' | Select-Object -First 1
    if (!$taskDll) { throw ('Missing Crystal 13 SDK reference: '+$taskReference.Value) }
    $taskArgs += ('-p:'+$taskReference.Key+'='+$taskDll.FullName)
}
& dotnet @taskArgs
if ($LASTEXITCODE -ne 0) { throw 'Experimental editor build failed' }
