param([Parameter(Mandatory)][ValidateSet("stage","publish")][string]$Mode,
      [string]$Bundle="src-tauri/target/release/bundle")
$ErrorActionPreference = 'Stop'
$version = (Get-Content package.json -Raw | ConvertFrom-Json).version
$tag = "v$version"
$repo = $env:GITHUB_REPOSITORY
if ($tag -cne $env:GITHUB_REF_NAME -or $version -notmatch '^\d+\.\d+\.\d+(-beta\.\d+)?$') { throw 'Invalid release tag' }
$beta = $version.Contains('-')
$out = Join-Path $env:RUNNER_TEMP 'acars-release'
$names = @{nsis="OpenSim ACARS_${version}_x64-setup.exe"}
if (!$beta) { $names.msi = "OpenSim ACARS_${version}_x64_en-US.msi" }
$expected = @('latest.json','OpenSim-ACARS-MSFS-Companion.zip')
$platforms = @{}
if ($Mode -eq 'stage') { New-Item -ItemType Directory -Path $out -Force | Out-Null }
foreach ($kind in $names.Keys) {
    $file = $names[$kind]
    $name = $file.Replace(' ','.')
    $expected += @($name,"$name.sig")
    if ($Mode -eq 'stage') {
        Copy-Item -LiteralPath "$Bundle/$kind/$file" -Destination "$out/$name"
        Copy-Item -LiteralPath "$Bundle/$kind/$file.sig" -Destination "$out/$name.sig"
    }
    $signature = (Get-Content "$out/$name.sig" -Raw).Trim()
    $comment = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($signature))
    if ($comment -notmatch ('(?m)^trusted comment: .*version:' + [regex]::Escape($version) + '\s*$')) { throw "Signature version mismatch for $name" }
    $platforms["windows-x86_64-$kind"] = @{url="https://github.com/$repo/releases/download/$tag/$name";signature=$signature}
}
$platforms['windows-x86_64'] = $platforms['windows-x86_64-nsis']
if ($Mode -eq 'stage') {
    Compress-Archive msfs-bridge/package/opensim-acars-telemetry "$out/OpenSim-ACARS-MSFS-Companion.zip" -Force
    $manifest = @{version=$version;platforms=$platforms;pub_date=[DateTime]::UtcNow.ToString('yyyy-MM-ddTHH:mm:ssZ');notes="OpenSim ACARS $tag · https://github.com/$repo/releases/tag/$tag"}
    $manifest | ConvertTo-Json -Depth 6 | Set-Content "$out/latest.json" -Encoding utf8NoBOM
}
$files = @(Get-ChildItem $out -File)
if (Compare-Object $expected $files.Name) { throw 'Unexpected installer set' }
$staged = Get-Content "$out/latest.json" -Raw | ConvertFrom-Json
if ($staged.version -cne $version) { throw 'Manifest version mismatch' }
foreach ($key in $platforms.Keys) {
    if ($staged.platforms.$key.url -cne $platforms[$key].url -or $staged.platforms.$key.signature -cne $platforms[$key].signature) {
        throw 'Manifest does not match the signed installers'
    }
}
if ($Mode -eq 'stage') { return }

$api = "https://api.github.com/repos/$repo"
$auth = @{Authorization="Bearer $env:GH_TOKEN";Accept='application/vnd.github+json'}
function Find-TaggedRelease {
    for ($page=1; ; $page++) {
        $items = @(Invoke-RestMethod "$api/releases?per_page=100&page=$page" -Headers $auth | ForEach-Object { $_ })
        foreach ($item in $items) { if ($item.tag_name -ceq $tag) { return $item } }
        if ($items.Count -lt 100) { return }
    }
}
$release = Find-TaggedRelease
if (!$release) {
    # Use the existing protected tag. Do not request tag creation at a historical SHA.
    $body = @{tag_name=$tag;name="OpenSim ACARS $tag";draft=$true;prerelease=$beta;generate_release_notes=$true}
    $release = Invoke-RestMethod "$api/releases" -Method Post -Headers $auth -ContentType 'application/json' -Body ($body | ConvertTo-Json)
}
if (!$release.draft -or $release.tag_name -cne $tag -or $release.prerelease -ne $beta) { throw 'Refusing to overwrite a published or mismatched release' }
$id = $release.id
if ($release.assets | Where-Object name -notin $expected) { throw 'Draft has unexpected assets' }
foreach ($file in $files) {
    $name = $file.Name
    $old = $release.assets | Where-Object name -eq $name
    $hash = 'sha256:' + (Get-FileHash $file.FullName).Hash.ToLowerInvariant()
    if ($old -and $old.digest -eq $hash) { continue }
    if ($old) {
        if (!(Invoke-RestMethod "$api/releases/$id" -Headers $auth).draft) { throw 'Release was published during upload' }
        Invoke-RestMethod "$api/releases/assets/$($old.id)" -Method Delete -Headers $auth | Out-Null
    }
    Invoke-RestMethod "https://uploads.github.com/repos/$repo/releases/$id/assets?name=$name" -Method Post -Headers $auth -ContentType 'application/octet-stream' -InFile $file.FullName | Out-Null
}
$ready = Invoke-RestMethod "$api/releases/$id" -Headers $auth
if (!$ready.draft -or $ready.tag_name -cne $tag -or $ready.assets.Count -ne $expected.Count) { throw 'Incomplete draft' }
foreach ($file in $files) {
    $asset = $ready.assets | Where-Object name -eq $file.Name
    if ($asset.state -ne 'uploaded' -or $asset.digest -ne ('sha256:' + (Get-FileHash $file.FullName).Hash.ToLowerInvariant())) { throw "Failed verification for $($file.Name)" }
}
$publish = @{draft=$false;prerelease=$beta;make_latest=$(if ($beta) {'false'} else {'true'})}
$result = Invoke-RestMethod "$api/releases/$id" -Method Patch -Headers $auth -ContentType 'application/json' -Body ($publish | ConvertTo-Json)
if ($result.draft -or $result.prerelease -ne $beta) { throw 'Publication did not complete' }
$result.html_url
