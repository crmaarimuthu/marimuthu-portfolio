# Machine counters beside a sustained-FPS run (Windows): CPU performance
# (% of the 1.8 GHz base on the test i7-8550U), firmware performance limit,
# CPU utility and the GPU 3D engine load. Temperature is not readable
# without vendor tools on the test machine (MSAcpi_ThermalZoneTemperature:
# "Not supported").
#
# Usage: powershell -File tools/sample-machine-counters.ps1 -Minutes 60 -Out docs/testing/audit/sustained-60/counters.csv
param([int]$Minutes = 60, [int]$EverySec = 30, [string]$Out = "counters.csv")
$end = (Get-Date).AddMinutes($Minutes)
"time,cpuPerfPct,cpuLimitPct,cpuUtilPct,gpu3dPct" | Out-File -FilePath $Out -Encoding utf8
while ((Get-Date) -lt $end) {
  $p = Get-CimInstance Win32_PerfFormattedData_Counters_ProcessorInformation -Filter "Name='_Total'"
  $g = Get-CimInstance Win32_PerfFormattedData_GPUPerformanceCounters_GPUEngine | Where-Object { $_.Name -like '*engtype_3D*' }
  $gpu = ($g | Measure-Object UtilizationPercentage -Sum).Sum
  "$((Get-Date).ToString('s')),$($p.PercentProcessorPerformance),$($p.PercentPerformanceLimit),$($p.PercentProcessorUtility),$gpu" | Out-File -FilePath $Out -Append -Encoding utf8
  Start-Sleep -Seconds $EverySec
}
