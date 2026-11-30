# Run as administrator. Puts Logitech's LampArray service back as it was (automatic).
Set-Service -Name logi_lamparray_service -StartupType Automatic
Start-Service -Name logi_lamparray_service
