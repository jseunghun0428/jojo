param([string]$Source = (Join-Path $PSScriptRoot '..\..\영걸전'))
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
$data = Join-Path $Source 'yeonggeol\data'
$index = [IO.File]::ReadAllBytes((Join-Path $data 'wmap.idx'))
$archive = [IO.File]::ReadAllBytes((Join-Path $data 'wmap.grp'))
if ($index.Length % 4 -or [BitConverter]::ToUInt32($index,$index.Length-4) -ne $archive.Length) {
    throw 'wmap.idx and wmap.grp do not match'
}

# Columns preserve the original slot offsets. Each row is one troop/team pair.
# Individual officer sets are not consecutive. Keep the row order in src/yeonggeol.ts.
# Each triplet is enemy, guest, ally.
$bases = @(
    320, 370, 420,          # 방패병
    28250, 29850, 28850,    # 방패 없는 철갑 창병
    30600, 30500, 29200,    # 철갑기병
    50250, 29550, 24550     # 철갑 노병
)
$sheet = [Drawing.Bitmap]::new(46*64,12*64)
$graphics = [Drawing.Graphics]::FromImage($sheet)
try {
    for ($row = 0; $row -lt $bases.Length; $row++) {
        $base = $bases[$row]
        foreach ($slot in (0,1,4,5,8,9,12,13 + (16..28) + (30..45))) {
            $id = $base + $slot
            $start = [BitConverter]::ToUInt32($index,($id-1)*4)
            $end = [BitConverter]::ToUInt32($index,$id*4)
            if ($end -le $start -or $end -gt $archive.Length) { throw "Missing frame $id" }
            $stream = [IO.MemoryStream]::new($archive,$start,($end-$start),$false)
            $frame = [Drawing.Image]::FromStream($stream)
            try {
                $size = if ($slot -ge 30) {64} else {48}
                if ($frame.Width -ne $size -or $frame.Height -ne $size) { throw "Invalid frame $id" }
                $pad = (64-$size)/2
                # DrawImageUnscaled uses physical DPI and can spill into neighbouring slots.
                $dest = [Drawing.Rectangle]::new(($slot*64+$pad), ($row*64+$pad), $size, $size)
                $graphics.DrawImage($frame, $dest, 0, 0, $size, $size, [Drawing.GraphicsUnit]::Pixel)
            } finally {
                $frame.Dispose()
                $stream.Dispose()
            }
        }
    }
    $output = [IO.Directory]::CreateDirectory((Join-Path $PSScriptRoot '..\local-graphics'))
    $sheet.Save((Join-Path $output.FullName 'yeonggeol-units.png'), [Drawing.Imaging.ImageFormat]::Png)
    Write-Output 'Packed 444 frames into local-graphics/yeonggeol-units.png'
} finally {
    $graphics.Dispose()
    $sheet.Dispose()
}
