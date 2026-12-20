# Local contract test. No network, signing key or installer execution.
$ErrorActionPreference='Stop'
$root = Join-Path ([IO.Path]::GetTempPath()) ("acars-test-"+[guid]::NewGuid())
$scriptPath = (Resolve-Path "$PSScriptRoot/../scripts/windows-release.ps1").Path
$env:RUNNER_TEMP = $root
$env:GITHUB_REPOSITORY = 'example/acars'
$env:GH_TOKEN = 'fixture'
function Invoke-RestMethod($Uri,$Method,$Headers,$ContentType,$Body,$InFile) {
    if ($Uri -like '*/releases?per_page=*') { return $global:mockRelease }
    if ($Method -eq 'Post' -and $Uri.EndsWith('/releases')) {
        $params = $Body | ConvertFrom-Json
        if (!$params.draft -or $params.target_commitish -or $global:mockRelease) { throw 'Incorrect release creation' }
        $global:mockRelease = @{id=71;draft=$true;tag_name=$params.tag_name;prerelease=$params.prerelease;assets=@()}
        return $global:mockRelease
    }
    if ($Uri -like '*/releases/71/assets?name=*') {
        if ($global:interrupt -and $global:mockRelease.assets.Count -eq 1) { throw 'Mock connection lost' }
        $global:mockRelease.assets += @{id=($global:mockRelease.assets.Count+1);name=(Split-Path $InFile -Leaf);state='uploaded';digest=('sha256:'+(Get-FileHash $InFile).Hash.ToLowerInvariant())}
        return
    }
    if (!$Uri.EndsWith('/releases/71')) { throw "Unexpected API call $Uri" }
    if ($Method -eq 'Patch') {
        $params=$Body | ConvertFrom-Json
        if ($params.draft -or $params.make_latest -ne (!$params.prerelease).ToString()) { throw 'Incorrect release channel' }
        $global:mockRelease.draft=$false
    }
    return $global:mockRelease
}
New-Item $root -ItemType Directory | Out-Null
Push-Location $root
try {
    New-Item msfs-bridge/package/opensim-acars-telemetry -ItemType Directory -Force | Out-Null
    'fixture' | Set-Content msfs-bridge/package/opensim-acars-telemetry/test.txt
    foreach ($v in '0.3.4-beta.2','0.3.4') {
        $env:GITHUB_REF_NAME="v$v"
        $env:RUNNER_TEMP=Join-Path $root $v
        @{version=$v}|ConvertTo-Json|Set-Content package.json
        foreach ($kind in 'msi','nsis') {
            New-Item "bundle/$kind" -ItemType Directory -Force | Out-Null
            $file=if($kind -eq 'msi'){"OpenSim ACARS_${v}_x64_en-US.msi"}else{"OpenSim ACARS_${v}_x64-setup.exe"}
            'test' | Set-Content "bundle/$kind/$file"
            [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes("trusted comment: timestamp:0 version:$v"))|Set-Content "bundle/$kind/$file.sig"
        }
        & $scriptPath stage -Bundle bundle
        $global:mockRelease=if ($v.Contains('-')) { @{id=71;draft=$true;tag_name="v$v";prerelease=$true;assets=@()} } else { $null }
        $global:interrupt=$true
        try { & $scriptPath publish; throw 'Missing failure' } catch { if($_.Exception.Message -ne 'Mock connection lost'){throw} }
        if (!$global:mockRelease.draft -or $global:mockRelease.assets.Count -ne 1) {throw 'Partial release escaped draft state'}
        $global:interrupt=$false
        & $scriptPath publish
        if($global:mockRelease.draft -or $global:mockRelease.assets.Count -ne $(if($v.Contains('-')){4}else{6})){throw 'Invalid published release'}
        try { & $scriptPath publish; throw 'Published twice' } catch { if($_.Exception.Message -notlike 'Refusing*'){throw} }
        Write-Output "Passed $v"
    }
} finally {
    Pop-Location
    if ((Resolve-Path $root).Path -eq $root -and (Split-Path $root -Leaf) -match '^acars-test-[0-9a-f-]{36}$') { Remove-Item -LiteralPath $root -Recurse -Force }
}
