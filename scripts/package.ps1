# Run through npm run package so the build, file list and permissions are checked first.
$ErrorActionPreference = 'Stop'
$version = (Get-Content -Raw -LiteralPath 'dist/manifest.json' | ConvertFrom-Json).version
if ($version -notmatch '^\d+\.\d+\.\d+$') { throw 'Invalid package version' }
$output = New-Item -ItemType Directory -Force -Path 'artifacts'
$name = "timeflow-history-$version.zip"
$archive = Join-Path $output.FullName $name
$temp = Join-Path $output.FullName ([guid]::NewGuid().ToString() + '.zip')
try {
  # Keep the package stable across clean builds with the same toolchain.
  $files = Get-ChildItem -LiteralPath 'dist' -File -Force | Sort-Object Name -Culture 'en-US'
  $writer = [IO.Compression.ZipFile]::Open($temp, [IO.Compression.ZipArchiveMode]::Create)
  try {
    foreach ($file in $files) {
      $entry = $writer.CreateEntry($file.Name)
      $entry.LastWriteTime = [DateTimeOffset]::new(1980, 1, 1, 0, 0, 0, [TimeSpan]::Zero)
      $source = $file.OpenRead()
      try {
        $stream = $entry.Open()
        try { $source.CopyTo($stream) } finally { $stream.Dispose() }
      } finally { $source.Dispose() }
    }
  } finally { $writer.Dispose() }
  $zip = [IO.Compression.ZipFile]::OpenRead($temp)
  try {
    if (Compare-Object $files.Name $zip.Entries.FullName -CaseSensitive) {
      throw 'Archive entries differ from the tested files'
    }
    foreach ($file in $files) {
      $stream = $zip.GetEntry($file.Name).Open()
      try {
        if ((Get-FileHash -InputStream $stream).Hash -ne (Get-FileHash -LiteralPath $file.FullName).Hash) {
          throw "Archive content mismatch for $($file.Name)"
        }
      } finally { $stream.Dispose() }
    }
  } finally { $zip.Dispose() }
  Move-Item -LiteralPath $temp -Destination $archive -Force
  Write-Output "$name ($($files.Count) files) SHA256 $((Get-FileHash -LiteralPath $archive).Hash)"
} finally {
  if (Test-Path -LiteralPath $temp) { Remove-Item -LiteralPath $temp }
}
