# Run as administrator. Restores the state from before 2026-11-30.
foreach ($s in 'LGHUBUpdaterService','OptionsPlusUpdaterService') { Set-Service -Name $s -StartupType Automatic }
Set-ItemProperty 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run' -Name LGHUB -Type Binary -Value ([byte[]](2,0,0,0,0,0,0,0,0,0,0,0))
