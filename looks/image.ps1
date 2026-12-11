# Reads a picture with Windows' own decoders (JPEG, PNG, GIF, BMP, TIFF, and WebP or HEIC where
# Windows has them), optionally writes it out again as a JPEG no wider than -MaxWidth, and prints
# a small copy of its pixels for looks/glass.js to take a palette from:
#
#   {"width":..,"height":..,"sampleWidth":..,"sampleHeight":..,"pixels":"<base64 BGRA>"}
#
#   powershell -NoProfile -ExecutionPolicy Bypass -File image.ps1 -In pic.png [-Out pic.jpg]

param(
  [Parameter(Mandatory = $true)][string]$In,
  [string]$Out = "",
  [int]$MaxWidth = 3840,
  [int]$Quality = 85,
  [int]$Sample = 96
)
$ErrorActionPreference = "Stop"
Add-Type -AssemblyName PresentationCore
Add-Type -AssemblyName WindowsBase
$I = [System.Windows.Media.Imaging.BitmapCreateOptions]
$C = [System.Windows.Media.Imaging.BitmapCacheOption]

$stream = [System.IO.File]::OpenRead((Resolve-Path -LiteralPath $In).ProviderPath)
try {
  $decoder = [System.Windows.Media.Imaging.BitmapDecoder]::Create($stream, $I::IgnoreColorProfile, $C::OnLoad)
} finally {
  $stream.Close()
}
[System.Windows.Media.Imaging.BitmapSource]$frame = $decoder.Frames[0]

# Turn photos the way the camera says they were held (EXIF orientation 3, 6, 8).
$angle = 0
try {
  $o = $frame.Metadata.GetQuery("/app1/ifd/{ushort=274}")
  if ($o -eq 3) { $angle = 180 } elseif ($o -eq 6) { $angle = 90 } elseif ($o -eq 8) { $angle = 270 }
} catch {}
if ($angle -ne 0) {
  $frame = New-Object System.Windows.Media.Imaging.TransformedBitmap($frame, (New-Object System.Windows.Media.RotateTransform($angle)))
}

function Scaled([System.Windows.Media.Imaging.BitmapSource]$src, [double]$s) {
  if ($s -ge 1) { return $src }
  return New-Object System.Windows.Media.Imaging.TransformedBitmap($src, (New-Object System.Windows.Media.ScaleTransform($s, $s)))
}
function Bgr32([System.Windows.Media.Imaging.BitmapSource]$src) {
  return New-Object System.Windows.Media.Imaging.FormatConvertedBitmap($src, [System.Windows.Media.PixelFormats]::Bgr32, $null, 0)
}

if ($Out -ne "") {
  $big = Bgr32 (Scaled $frame ([Math]::Min(1.0, $MaxWidth / $frame.PixelWidth)))
  $enc = New-Object System.Windows.Media.Imaging.JpegBitmapEncoder
  $enc.QualityLevel = $Quality
  $enc.Frames.Add([System.Windows.Media.Imaging.BitmapFrame]::Create($big))
  $fs = [System.IO.File]::Create($Out)
  try { $enc.Save($fs) } finally { $fs.Close() }
}

$small = Bgr32 (Scaled $frame ($Sample / $frame.PixelWidth))
$w = $small.PixelWidth
$h = $small.PixelHeight
$bytes = New-Object byte[] ($w * $h * 4)
$small.CopyPixels($bytes, $w * 4, 0)
[Console]::Out.Write((@{ width = $frame.PixelWidth; height = $frame.PixelHeight; sampleWidth = $w; sampleHeight = $h; pixels = [Convert]::ToBase64String($bytes) } | ConvertTo-Json -Compress))
