# Fair resource comparison of two builds: each started fresh, measured with the window on Home, then hidden in the tray.
# Usage: pwsh tools/compare.ps1 -Old better-ghub-2026-12-03-3d.exe -New better-ghub.exe
param([string]$Old, [string]$New, [int]$Seconds = 30, [int]$Settle = 20)
$root = Split-Path $PSScriptRoot
Add-Type @'
using System; using System.Text; using System.Runtime.InteropServices;
public class BW { public delegate bool P(IntPtr h, IntPtr l);
[DllImport("user32.dll")] static extern bool EnumWindows(P p, IntPtr l);
[DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
[DllImport("user32.dll")] static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
[DllImport("user32.dll")] public static extern bool PostMessage(IntPtr h, uint m, IntPtr w, IntPtr l);
public static IntPtr Main(uint id){ IntPtr r=IntPtr.Zero; EnumWindows((h,l)=>{uint p; GetWindowThreadProcessId(h,out p); var s=new StringBuilder(256); GetWindowText(h,s,256); if(p==id && s.ToString()=="Better G-Hub"){r=h; return false;} return true;},IntPtr.Zero); return r;} }
'@
foreach ($exe in @($Old, $New)) {
  $name = [IO.Path]::GetFileNameWithoutExtension($exe)
  Get-Process better-ghub* -ErrorAction SilentlyContinue | Stop-Process -Force; Start-Sleep 6
  # The single-instance lock can outlive the stopped process for a moment: start until it stays up.
  for ($i = 0; $i -lt 5 -and -not (Get-Process $name -ErrorAction SilentlyContinue); $i++) { Start-Process (Join-Path $root $exe); Start-Sleep 5 }
  Start-Process (Join-Path $root $exe); Start-Sleep $Settle
  if (-not (Get-Process $name -ErrorAction SilentlyContinue)) { throw "$exe did not stay running" }
  & (Join-Path $PSScriptRoot 'measure.ps1') -Seconds $Seconds -Label "$name shown" -Name $name
  $p = Get-Process $name; [void][BW]::PostMessage([BW]::Main([uint32]$p.Id), 0x10, 0, 0); Start-Sleep 10
  & (Join-Path $PSScriptRoot 'measure.ps1') -Seconds $Seconds -Label "$name tray" -Name $name
}
