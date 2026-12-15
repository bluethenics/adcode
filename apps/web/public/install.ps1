# ADCode installer for Windows.
#
#   irm https://adcode.bluethenics.com/install.ps1 | iex
#
# Fetches the latest release from GitHub, downloads the installer, checks its SHA-256
# against the checksum GitHub publishes alongside it, and runs it.
#
# The checksum check is the point. This script is piped straight into a shell, so anyone
# running it is trusting this file and whatever it downloads. Verifying the download
# against the release metadata means a tampered mirror or a truncated download is caught
# before anything executes.

$ErrorActionPreference = 'Stop'

$Owner = if ($env:ADCODE_GH_OWNER) { $env:ADCODE_GH_OWNER } else { 'bluethenics' }
$Repo  = if ($env:ADCODE_GH_REPO)  { $env:ADCODE_GH_REPO }  else { 'adcode' }
$Api   = "https://api.github.com/repos/$Owner/$Repo/releases/latest"

$Site  = if ($env:ADCODE_SITE) { $env:ADCODE_SITE } else { 'https://adcode.bluethenics.com' }

function Fail($message) {
    # This script can run inside an existing interactive shell via Invoke-Expression.
    throw $message
}

Write-Host ""
Write-Host "  ADCode" -ForegroundColor Cyan
Write-Host "  An editor that pays you back."
Write-Host ""

if ([Environment]::Is64BitOperatingSystem -eq $false) {
    Fail "ADCode needs 64-bit Windows."
}

Write-Host "  Finding the latest release..."

try {
    $release = Invoke-RestMethod -Uri $Api -Headers @{ 'User-Agent' = 'adcode-installer' }
} catch {
    Fail "Couldn't reach GitHub to find a release. Check your connection and try again."
}

$version = $release.tag_name
$asset = $release.assets | Where-Object { $_.name -eq 'ADCode-Setup-x64.exe' } | Select-Object -First 1

if (-not $asset) {
    Fail "That release has no Windows installer in it. See what is published: $Site/versions"
}

Write-Host "  Found $version ($([math]::Round($asset.size / 1MB)) MB)"

if ($asset.digest -notmatch '^sha256:([a-fA-F0-9]{64})$') {
    Fail "This release has no valid checksum for the Windows installer. Nothing was installed."
}
$expected = $Matches[1]

# Downloaded to a per-user temp path rather than a shared one: a fixed name in a
# world-writable directory is a file another user could swap between download and launch.
$target = Join-Path ([System.IO.Path]::GetTempPath()) "adcode-$([guid]::NewGuid().ToString('N')).exe"

Write-Host "  Downloading..."
try {
    try {
        Invoke-WebRequest -Uri $asset.browser_download_url -OutFile $target -UseBasicParsing
    } catch {
        Fail "Download failed. Try again, or see what is published at $Site/versions"
    }
    $actual = (Get-FileHash -LiteralPath $target -Algorithm SHA256).Hash
    if ($actual -ne $expected) {
        Fail "The download didn't match its published checksum. Nothing was installed."
    }
    Write-Host "  Checksum verified."
    Write-Host ""
    Write-Host "  Starting the installer..."
    $installer = Start-Process -FilePath $target -Wait -PassThru
    if ($installer.ExitCode -ne 0) {
        Fail "Setup did not finish (exit code $($installer.ExitCode)). See $Site/support for help."
    }
} finally {
    Remove-Item -LiteralPath $target -Force -ErrorAction SilentlyContinue
}

Write-Host ""
Write-Host "  Installed." -ForegroundColor Green

# Everything somebody installing from a terminal needs next, printed in the terminal.
#
# A person who installs this way may never open the website, so the four things they will
# actually need - how to launch it, how it updates, how to remove it, and where to get
# help - are stated here rather than linked to. The ads line is here for the same reason:
# it is the one thing about this editor nobody should discover by surprise.
Write-Host ""
Write-Host "  Next" -ForegroundColor White
Write-Host "    Launch            the Start menu"
Write-Host ""
Write-Host "  Looking after it" -ForegroundColor White
Write-Host "    Updates           download automatically, then restart when prompted"
Write-Host "    Reinstall         run this same command again"
Write-Host "    Uninstall         Settings, Apps, Installed apps, ADCode"
Write-Host ""
Write-Host "  Help" -ForegroundColor White
Write-Host "    In the app        Settings, Feature guide"
Write-Host "    Documentation     $Site/docs"
Write-Host "    Something wrong   $Site/support"
Write-Host ""
Write-Host "  ADCode shows an occasional sponsored card and credits you half of what it pays." -ForegroundColor DarkGray
Write-Host "  Choose how often, or turn cards off, in Settings, ADCode account, Sponsored cards." -ForegroundColor DarkGray
Write-Host ""
