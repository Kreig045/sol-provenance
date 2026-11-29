param(
    [string] $OutputFile
)

$ErrorActionPreference = 'Stop'
$repository = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..')).Path
$target = Join-Path $repository 'target'
$cache = Join-Path $target 'windows-demo-cache'
$temporaryRoot = (Resolve-Path -LiteralPath ([IO.Path]::GetTempPath())).Path
$stage = Join-Path $temporaryRoot ('pvs-' + [Guid]::NewGuid().ToString('N').Substring(0, 12))
if (-not $OutputFile) {
    $OutputFile = Join-Path $target 'sol-provenance-localnet-windows-x64.zip'
}
$archive = $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($OutputFile)
if (Test-Path -LiteralPath $archive) {
    throw "Output already exists: $archive"
}

$runtimes = @(
    @{
        Name = 'node-v24.14.0-win-x64.zip'
        Url = 'https://nodejs.org/dist/v24.14.0/node-v24.14.0-win-x64.zip'
        Sha256 = '313fa40c0d7b18575821de8cb17483031fe07d95de5994f6f435f3b345f85c66'
    }
    @{
        Name = 'MinGit-2.56.1-64-bit.zip'
        Url = 'https://github.com/git-for-windows/git/releases/download/v2.56.1.windows.1/MinGit-2.56.1-64-bit.zip'
        Sha256 = '4a92850b6e917da4fd010669b614b55dccf5b0ec333a534cc4be4700dfefdafd'
    }
    @{
        Name = 'solana-release-x86_64-pc-windows-msvc.tar.bz2'
        Url = 'https://github.com/anza-xyz/agave/releases/download/v2.3.13/solana-release-x86_64-pc-windows-msvc.tar.bz2'
        Sha256 = '9d68b2434b9b1857514893f2fed273e727c51f1cc107701f2b66128eb69ad318'
    }
)

function Invoke-NativeCommand {
    param([string] $Command, [string[]] $Arguments)
    & $Command @Arguments
    if ($LASTEXITCODE -ne 0) {
        throw "$Command exited with code $LASTEXITCODE"
    }
}

function Get-CheckedArchive {
    param([hashtable] $Runtime)
    $cached = Join-Path $cache $Runtime.Name
    if ((Test-Path -LiteralPath $cached) -and (Get-FileHash -LiteralPath $cached).Hash -eq $Runtime.Sha256) {
        return $cached
    }
    $download = Join-Path $stage $Runtime.Name
    Invoke-NativeCommand curl.exe @('--fail', '--silent', '--show-error', '--location', '--retry', '2', $Runtime.Url, '--output', $download)
    if ((Get-FileHash -LiteralPath $download).Hash -ne $Runtime.Sha256) {
        throw "Checksum mismatch for $($Runtime.Name)"
    }
    Copy-Item -LiteralPath $download -Destination $cached -Force
    return $cached
}

function Copy-DemoPrograms {
    param([string] $Bundle)
    foreach ($name in @('sol_provenance.so', 'demo-v1/upgrade_target.so', 'demo-v2/upgrade_target.so')) {
        $source = Join-Path (Join-Path $target 'deploy') $name
        if (-not (Test-Path -LiteralPath $source -PathType Leaf)) {
            throw "Build the three SBF artifacts first. Missing $source"
        }
        $destination = Join-Path (Join-Path $Bundle 'target/deploy') $name
        New-Item -ItemType Directory -Path (Split-Path -Parent $destination) -Force | Out-Null
        Copy-Item -LiteralPath $source -Destination $destination
    }
}

$priorPath = $env:Path
try {
    New-Item -ItemType Directory -Path $cache, $stage -Force | Out-Null
    $bundle = Join-Path $stage 'bundle'
    $bundleCli = Join-Path $bundle 'cli'
    $bundleNode = Join-Path $bundle 'tools/node'
    $bundleGit = Join-Path $bundle 'tools/git'
    $bundleAgave = Join-Path $bundle 'tools/agave'
    New-Item -ItemType Directory -Path $bundleCli,$bundleNode,$bundleGit,$bundleAgave,(Join-Path $bundleCli 'test') -Force | Out-Null
    Copy-DemoPrograms $bundle

    Invoke-NativeCommand tar.exe @('-xf', (Get-CheckedArchive $runtimes[0]), '-C', $stage)
    Invoke-NativeCommand tar.exe @('-xf', (Get-CheckedArchive $runtimes[1]), '-C', $bundleGit)
    Invoke-NativeCommand tar.exe @('-xf', (Get-CheckedArchive $runtimes[2]), '-C', $stage)
    $node = Join-Path $stage 'node-v24.14.0-win-x64'
    $agave = Join-Path $stage 'solana-release/bin'
    Copy-Item -LiteralPath (Join-Path $node 'node.exe'), (Join-Path $node 'LICENSE') -Destination $bundleNode
    Copy-Item -LiteralPath (Join-Path $agave 'solana.exe'), (Join-Path $agave 'solana-test-validator.exe') -Destination $bundleAgave
    Copy-Item -LiteralPath (Join-Path $repository 'LICENSE') -Destination $bundle
    Copy-Item -LiteralPath (Join-Path $repository 'cli/test/run-local-demo.mjs') -Destination (Join-Path $bundleCli 'test')
    $fixture = 'tests/fixtures/upgrade-target'
    New-Item -ItemType Directory -Path (Join-Path $bundle "$fixture/src") | Out-Null
    foreach ($file in @("$fixture/Cargo.toml", "$fixture/src/lib.rs")) {
        Copy-Item -LiteralPath (Join-Path $repository $file) -Destination (Join-Path $bundle $file)
    }

    $buildCli = Join-Path $stage 'build/cli'
    $buildHooks = Join-Path $stage 'build/hooks'
    New-Item -ItemType Directory -Path $buildCli,$buildHooks -Force | Out-Null
    Copy-Item -LiteralPath (Join-Path $repository 'cli/src') -Destination $buildCli -Recurse
    foreach ($name in @('package.json', 'package-lock.json', 'tsconfig.json')) {
        Copy-Item -LiteralPath (Join-Path $repository "cli/$name") -Destination $buildCli
    }
    Copy-Item -LiteralPath (Join-Path $repository 'hooks/plumbus-commit-hook.ts') -Destination $buildHooks
    $env:Path = "$node;$priorPath"
    $npm = Join-Path $node 'npm.cmd'
    Invoke-NativeCommand $npm @('--prefix', $buildCli, 'ci', '--ignore-scripts', '--no-audit', '--no-fund')
    Invoke-NativeCommand $npm @('--prefix', $buildCli, 'run', 'build')
    Invoke-NativeCommand $npm @('--prefix', $buildCli, 'ci', '--omit=dev', '--ignore-scripts', '--no-audit', '--no-fund')
    foreach ($name in @('dist', 'node_modules', 'package.json')) {
        Copy-Item -LiteralPath (Join-Path $buildCli $name) -Destination $bundleCli -Recurse
    }

    @'
@echo off
setlocal
set "PATH=%~dp0tools\node;%~dp0tools\git\cmd;%~dp0tools\agave;%SystemRoot%\System32;%SystemRoot%"
"%~dp0tools\node\node.exe" "%~dp0cli\test\run-local-demo.mjs"
exit /b %errorlevel%
'@ | Set-Content -LiteralPath (Join-Path $bundle 'run-demo.cmd') -Encoding Ascii
    @'
@echo off
setlocal
set "PATH=%~dp0tools\git\cmd;%SystemRoot%\System32;%SystemRoot%"
"%~dp0tools\node\node.exe" "%~dp0cli\dist\index.js" %*
exit /b %errorlevel%
'@ | Set-Content -LiteralPath (Join-Path $bundle 'pvs.cmd') -Encoding Ascii
    @'
Run run-demo.cmd to test an approved and a rejected upgrade on a local validator.
The demo uses loopback ports 18899-18902 and writes a temporary validator ledger.
Run pvs.cmd --help to use the bundled CLI in your own Git working tree.

Node.js: https://nodejs.org/dist/v24.14.0/
MinGit: https://github.com/git-for-windows/git/releases/tag/v2.56.1.windows.1
Agave source and license: https://github.com/anza-xyz/agave/tree/v2.3.13
'@ | Set-Content -LiteralPath (Join-Path $bundle 'README.txt') -Encoding Ascii
    Add-Type -AssemblyName System.IO.Compression.FileSystem
    $completed = Join-Path $stage 'bundle.zip'
    [IO.Compression.ZipFile]::CreateFromDirectory($bundle, $completed, [IO.Compression.CompressionLevel]::Fastest, $false)
    [IO.File]::Move($completed, $archive)
    Get-FileHash -LiteralPath $archive -Algorithm SHA256
} finally {
    $env:Path = $priorPath
    if (Test-Path -LiteralPath $stage) {
        $resolved = (Resolve-Path -LiteralPath $stage).Path
        $prefix = $temporaryRoot.TrimEnd('\') + '\'
        if (-not $resolved.StartsWith($prefix, [StringComparison]::OrdinalIgnoreCase)) {
            throw "Unexpected build directory: $resolved"
        }
        Remove-Item -LiteralPath $resolved -Force -Recurse
    }
}
