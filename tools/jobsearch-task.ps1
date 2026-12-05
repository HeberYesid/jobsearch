[CmdletBinding()]
param(
    [ValidateSet('Preview', 'Install', 'Status', 'Remove')]
    [string]$Action = 'Preview',
    [string]$DataDir = $env:JOBSEARCH_DATA_DIR
)

$ErrorActionPreference = 'Stop'
$account = [System.Security.Principal.WindowsIdentity]::GetCurrent()
$taskName = 'Jobsearch-' + $account.User.Value
if ($Action -eq 'Status') {
    Get-ScheduledTaskInfo -TaskName $taskName -TaskPath '\'
    return
}
if ($Action -eq 'Remove') {
    Unregister-ScheduledTask -TaskName $taskName -TaskPath '\' -Confirm:$false
    return
}

$repo = Split-Path $PSScriptRoot -Parent
$worker = (Get-Item -LiteralPath (Join-Path $repo 'app/src/background.ts')).FullName
$bun = (Get-Command bun.exe -CommandType Application | Select-Object -First 1).Source
if (!$DataDir) { $DataDir = Join-Path $repo 'job_scraper/local' }
if (![IO.Path]::IsPathRooted($DataDir) -or $DataDir -notmatch '^(?:[A-Za-z]:[\\/]|\\\\)') {
    throw 'DataDir debe ser una ruta absoluta.'
}
# End the quoted argument with a dot even when the selected directory is a drive root.
$directory = Join-Path ([IO.Path]::GetFullPath($DataDir)) '.'
$command = New-ScheduledTaskAction -Execute $bun -Argument ('"{0}" "{1}"' -f $worker, $directory) -WorkingDirectory $repo
$timer = New-ScheduledTaskTrigger -Once -At (Get-Date).AddMinutes(1) -RepetitionInterval (New-TimeSpan -Minutes 15)
$logon = New-ScheduledTaskTrigger -AtLogOn -User $account.Name
$principal = New-ScheduledTaskPrincipal -UserId $account.Name -LogonType Interactive -RunLevel Limited
$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -MultipleInstances IgnoreNew -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries
$task = New-ScheduledTask -Action $command -Trigger @($timer, $logon) -Principal $principal -Settings $settings -Description 'Jobsearch: ejecutar las busquedas locales pendientes.'
if ($Action -eq 'Preview') { $task; return }
Register-ScheduledTask -TaskName $taskName -TaskPath '\' -InputObject $task
