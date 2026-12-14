$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$source = Join-Path $root 'android-control'
$sdk = $env:ANDROID_HOME
if (!$sdk) { $sdk = $env:ANDROID_SDK_ROOT }
if (!$sdk -or !$env:JAVA_HOME) { throw 'Configura ANDROID_HOME y JAVA_HOME antes de compilar.' }
$tools = Join-Path $sdk 'build-tools/36.0.0'
$platform = Join-Path $sdk 'platforms/android-36/android.jar'
$java = Join-Path $env:JAVA_HOME 'bin'
$cache = Join-Path $source '.build'
$work = Join-Path $cache ([Guid]::NewGuid().ToString('N'))
$key = Join-Path $cache 'margen-control.keystore'
$apk = Join-Path $root 'Margen-Control.apk'

function Invoke-AndroidTool([string]$program, [string[]]$arguments) {
    & $program @arguments
    if ($LASTEXITCODE -ne 0) { throw "Falló $program (código $LASTEXITCODE)." }
}

New-Item -ItemType Directory -Force -Path "$work/classes","$work/dex" | Out-Null
try {
    Invoke-AndroidTool "$tools/aapt2.exe" @('compile', '--dir', "$source/res", '-o', "$work/resources.zip")
    Invoke-AndroidTool "$tools/aapt2.exe" @('link', '-o', "$work/unsigned.apk", '-I', $platform, '--manifest', "$source/AndroidManifest.xml", "$work/resources.zip")
    Invoke-AndroidTool "$java/javac.exe" @('-encoding', 'UTF-8', '--release', '8', '-classpath', $platform, '-d', "$work/classes", "$source/ControlActivity.java")
    $classes = @(Get-ChildItem "$work/classes" -Recurse -Filter '*.class' | ForEach-Object FullName)
    Invoke-AndroidTool "$tools/d8.bat" (@('--lib', $platform, '--min-api', '24', '--output', "$work/dex") + $classes)
    Invoke-AndroidTool "$java/jar.exe" @('uf', "$work/unsigned.apk", '-C', "$work/dex", 'classes.dex')
    Invoke-AndroidTool "$tools/zipalign.exe" @('-f', '4', "$work/unsigned.apk", "$work/aligned.apk")
    if (!(Test-Path -LiteralPath $key)) {
        Invoke-AndroidTool "$java/keytool.exe" @('-genkeypair', '-keystore', $key, '-storepass', 'margen-control',
            '-keypass', 'margen-control', '-alias', 'margen', '-keyalg', 'RSA', '-keysize', '2048', '-validity', '10000', '-dname', 'CN=Margen Control')
    }
    Invoke-AndroidTool "$tools/apksigner.bat" @('sign', '--ks', $key, '--ks-key-alias', 'margen',
        '--ks-pass', 'pass:margen-control', '--key-pass', 'pass:margen-control', '--out', "$work/Margen-Control.apk", "$work/aligned.apk")
    Invoke-AndroidTool "$tools/apksigner.bat" @('verify', '--verbose', "$work/Margen-Control.apk")
    Copy-Item -LiteralPath "$work/Margen-Control.apk" -Destination $apk -Force
    Write-Output $apk
} finally {
    $resolved = (Resolve-Path -LiteralPath $work).Path
    $parent = (Resolve-Path -LiteralPath $cache).Path
    if ((Split-Path -Parent $resolved) -eq $parent) { Remove-Item -LiteralPath $resolved -Recurse -Force }
}
