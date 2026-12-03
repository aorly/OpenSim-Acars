param([string]$Sdk = 'C:\MSFS 2024 SDK')
$ErrorActionPreference = 'Stop'
Push-Location $PSScriptRoot
try {
    $reader = Get-Content -Raw (Join-Path $PSScriptRoot '../src-tauri/src/sim/simconnect.rs')
    $block = ($reader -split 'pub const SUBSCRIBED_LVARS: &\[&str\] = &\[',2)[1] -split '\];',2
    $names = @([regex]::Matches($block[0], '"([^"\r\n]+)"') | ForEach-Object {$_.Groups[1].Value})
    [uint32]$hash = 2166136261
    foreach ($name in $names) {
        foreach ($byte in [System.Text.Encoding]::UTF8.GetBytes($name + [char]0)) {
            $hash = [uint32](([uint64]($hash -bxor $byte) * 16777619) -band 0xffffffffL)
        }
    }
    $header = "// Generated from SUBSCRIBED_LVARS by build.ps1. Do not edit by hand.`nstatic const unsigned schema_hash = ${hash}u;`nstatic const char* names[] = {`n"
    $header += ($names | ForEach-Object {'    ' + (ConvertTo-Json -Compress $_) + ','}) -join "`n"
    $header += "`n};`n"
    [System.IO.File]::WriteAllText((Join-Path $PSScriptRoot 'variables.h'), $header)
    $package = Join-Path $PSScriptRoot 'package/opensim-acars-telemetry'
    New-Item -ItemType Directory -Force (Join-Path $package 'modules') | Out-Null
    & "$Sdk/WASM/llvm/bin/clang-cl.exe" /c /GS- /D_MSFS_WASM /D_LIBCPP_HAS_NO_THREADS /D_LIBCPP_NO_EXCEPTIONS /clang:-fms-extensions /clang:-fno-stack-protector /clang:-Wno-deprecated-declarations /clang:-Wno-ignored-attributes /clang:-O2 /clang:--target=wasm32-wasi "/clang:--sysroot=$Sdk/WASM/wasi-sysroot" "/I$Sdk/WASM/include" "/I$Sdk/SimConnect SDK/include" /I. /Fomodule.obj module.cpp
    if ($LASTEXITCODE -ne 0) {throw 'Module compilation failed'}
    & "$Sdk/WASM/llvm/bin/wasm-ld.exe" --no-entry --allow-undefined --export=module_init --export=module_deinit --export-table --export=__wasm_call_ctors -O2 -o (Join-Path $package 'modules/OpenSimAcarsTelemetry.wasm') module.obj
    if ($LASTEXITCODE -ne 0) {throw 'Module linking failed'}
    $manifest = @{dependencies=@();content_type='MISC';title='OpenSim ACARS Read-only Telemetry';manufacturer='';creator='OpenSim ACARS';package_version='1.0.0';minimum_game_version='1.36.2'}
    [System.IO.File]::WriteAllText((Join-Path $package 'manifest.json'), ($manifest | ConvertTo-Json -Depth 4))
    $wasm = Get-Item (Join-Path $package 'modules/OpenSimAcarsTelemetry.wasm')
    $layout = @{content=@(@{path='modules/OpenSimAcarsTelemetry.wasm';size=$wasm.Length;date=$wasm.LastWriteTimeUtc.ToFileTimeUtc()})}
    [System.IO.File]::WriteAllText((Join-Path $package 'layout.json'), ($layout | ConvertTo-Json -Depth 4))
    Write-Output "Built read-only telemetry module for $($names.Count) variables (schema $hash)."
} finally {Pop-Location}
