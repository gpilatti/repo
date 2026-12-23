# Instala o Guardião num telemóvel ligado por cabo e liga as permissões.
# Abrir com instalar-windows.bat. Faz o mesmo que instalar-mac.sh: mudar os dois em conjunto.
Set-Location $PSScriptRoot
$ProgressPreference = 'SilentlyContinue'
$apk = 'guardiao.apk'
$pkg = 'pt.guardiao.app'
$listener = "$pkg/$pkg.notify.MessageNotificationListener"

function Fail($why) { Write-Host "`nNÃO FICOU PRONTO: $why" -ForegroundColor Red; exit 1 }

if (-not (Test-Path $apk)) { Fail "falta o ficheiro $apk. Descompacte a pasta inteira." }

$found = Get-Command adb -ErrorAction SilentlyContinue
if ($found) { $adb = $found.Source } else {
    $adb = Join-Path $PSScriptRoot 'platform-tools\adb.exe'
    if (-not (Test-Path $adb)) {
        Write-Host 'A descarregar a ferramenta oficial da Google...'
        try {
            [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
            Invoke-WebRequest 'https://dl.google.com/android/repository/platform-tools-latest-windows.zip' -OutFile ferramenta.zip -UseBasicParsing -ErrorAction Stop
            Expand-Archive ferramenta.zip . -Force -ErrorAction Stop
            Remove-Item ferramenta.zip
        } catch { Fail 'não foi possível descarregar. Verifique a Internet.' }
    }
}

$phones = @(& $adb devices | Select-Object -Skip 1 | Where-Object { $_ -match '\S' })
if ($phones -match 'unauthorized') { Fail 'desbloqueie o telemóvel, aceite "Permitir depuração USB" e corra de novo.' }
$ready = @($phones | Where-Object { $_ -match '\sdevice\s*$' })
if ($ready.Count -eq 0) { Fail 'não encontro o telemóvel. Verifique o cabo e a "Depuração USB".' }
if ($ready.Count -gt 1) { Fail 'há mais do que um telemóvel ligado. Deixe só um.' }

# -n: sem isto, o adb fica com o que a pessoa escreve no teclado.
function Phone { (& $adb shell -n @args 2>&1 | Out-String).Trim() }

Write-Host "Telemóvel: $(Phone getprop ro.product.manufacturer) $(Phone getprop ro.product.model), Android $(Phone getprop ro.build.version.release)"
Write-Host "`nIsto dá ao Guardião acesso às notificações do WhatsApp e do email."
if ((Read-Host 'A pessoa leu o consentimento e aceitou? Escreva sim') -ne 'sim') { Fail 'sem consentimento não se instala.' }

Write-Host 'A instalar...'
$result = (& $adb install -r $apk 2>&1 | Out-String)
if ($result -match 'UPDATE_INCOMPATIBLE') { Fail 'há uma versão de teste antiga. Desinstale o Guardião no telemóvel e corra de novo.' }
if ($result -notmatch 'Success') { Fail "o telemóvel recusou a instalação: $result" }

$sdk = [int](Phone getprop ro.build.version.sdk)
if ($sdk -ge 33) { Phone pm grant $pkg android.permission.POST_NOTIFICATIONS | Out-Null }
Phone appops set $pkg ACCESS_RESTRICTED_SETTINGS allow | Out-Null # se for preciso ligar à mão, o botão não fica cinzento
Phone appops set $pkg SYSTEM_ALERT_WINDOW allow | Out-Null

# Confirma no próprio telemóvel, em vez de confiar nos comandos.
$script:missing = $false
function Check($name, $on) {
    if ($on) { Write-Host "  [ligado]  $name" -ForegroundColor Green }
    else { Write-Host "  [FALTA]   $name" -ForegroundColor Yellow; $script:missing = $true }
}
Write-Host ''
# Logo a seguir à instalação, o telemóvel pode ainda não conhecer a aplicação: repetir.
foreach ($try in 1..5) {
    $reply = Phone cmd notification allow_listener $listener
    Start-Sleep 2
    $reading = (Phone settings get secure enabled_notification_listeners) -match [regex]::Escape("$pkg/")
    if ($reading) { break }
}
Check 'Ver as mensagens que chegam' $reading
if (-not $reading) { Write-Host "            $reply" }
Check 'Mostrar avisos' ($sdk -lt 33 -or (Phone dumpsys package $pkg) -match 'POST_NOTIFICATIONS: granted=true')
Check 'Aviso grande' ((Phone appops get $pkg SYSTEM_ALERT_WINDOW) -match 'allow')

Phone am start -n "$pkg/.MainActivity" | Out-Null
if ($script:missing) { Fail 'ligue o que falta no Guardião, que já está aberto no telemóvel.' }
Write-Host "`nPRONTO. O Guardião está aberto no telemóvel. Siga o ficheiro LEIA-ME a partir do passo 5." -ForegroundColor Green
