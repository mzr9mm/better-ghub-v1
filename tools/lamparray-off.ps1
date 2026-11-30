# Run as administrator. Undo with lamparray-on.ps1
Set-Service -Name logi_lamparray_service -StartupType Disabled
Stop-Service -Name logi_lamparray_service -Force
