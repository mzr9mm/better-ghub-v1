# Measures what Better G-Hub costs: the app plus the WebView2 processes it started.
# Usage: pwsh tools/measure.ps1 [-Seconds 30] [-Label "before"] [-Name better-ghub]
# tools/compare.ps1 runs it on two builds, each started fresh, window shown and then hidden.
# Prints RAM (working set and private), average CPU and GPU over the window, and appends to tools/measure.log.
param([int]$Seconds = 30, [string]$Label = '', [string]$Name = 'better-ghub')

$app = Get-Process $Name -ErrorAction Stop | Select-Object -First 1
$all = Get-CimInstance Win32_Process | Select-Object ProcessId, ParentProcessId
$ids = [System.Collections.Generic.HashSet[int]]::new(); [void]$ids.Add($app.Id)
do { $n = $ids.Count; foreach ($p in $all) { if ($ids.Contains([int]$p.ParentProcessId)) { [void]$ids.Add([int]$p.ProcessId) } } } while ($ids.Count -ne $n)
$procs = $ids | ForEach-Object { Get-Process -Id $_ -ErrorAction SilentlyContinue }

$cpu0 = ($procs | ForEach-Object { $_.TotalProcessorTime.TotalMilliseconds } | Measure-Object -Sum).Sum
$gpuSamples = @()
$t0 = Get-Date
$pidFilter = $ids | ForEach-Object { "pid_$($_)_" }
for ($i = 0; $i -lt $Seconds; $i++) {
  try {
    $c = Get-Counter '\GPU Engine(*)\Utilization Percentage' -ErrorAction Stop
    $sum = 0
    foreach ($s in $c.CounterSamples) { foreach ($f in $pidFilter) { if ($s.InstanceName -like "$f*") { $sum += $s.CookedValue; break } } }
    $gpuSamples += $sum
  } catch { Start-Sleep 1 }
}
$el = ((Get-Date) - $t0).TotalMilliseconds
$procs = $ids | ForEach-Object { Get-Process -Id $_ -ErrorAction SilentlyContinue }
$cpu1 = ($procs | ForEach-Object { $_.TotalProcessorTime.TotalMilliseconds } | Measure-Object -Sum).Sum
$cores = [Environment]::ProcessorCount
$ws = [math]::Round((($procs | Measure-Object WorkingSet64 -Sum).Sum) / 1MB)
$pv = [math]::Round((($procs | Measure-Object PrivateMemorySize64 -Sum).Sum) / 1MB)
$cpu = [math]::Round(($cpu1 - $cpu0) / $el * 100 / $cores, 2)
$gpu = if ($gpuSamples.Count) { [math]::Round(($gpuSamples | Measure-Object -Average).Average, 2) } else { 'n/a' }
$line = "{0:yyyy-MM-dd HH:mm} {1,-22} procs={2} RAM(working set)={3} MB private={4} MB CPU={5}% (of all {6} threads) GPU={7}%" -f (Get-Date), $Label, $procs.Count, $ws, $pv, $cpu, $cores, $gpu
$line
Add-Content -Path (Join-Path $PSScriptRoot 'measure.log') -Value $line
