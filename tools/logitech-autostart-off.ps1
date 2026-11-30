# Run as administrator. Undo with logitech-autostart-on.ps1
foreach ($s in 'LGHUBUpdaterService','OptionsPlusUpdaterService') { Set-Service -Name $s -StartupType Manual }
