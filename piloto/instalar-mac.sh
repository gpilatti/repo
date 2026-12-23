#!/bin/bash
# Instala o Guardião num telemóvel ligado por cabo e liga as permissões. Mac e Linux.
# Uso: bash instalar-mac.sh
cd "$(dirname "$0")" || exit 1
APK=guardiao.apk
PKG=pt.guardiao.app
LISTENER=$PKG/$PKG.notify.MessageNotificationListener

fail() { echo; echo "NÃO FICOU PRONTO: $1"; exit 1; }

[ -f "$APK" ] || fail "falta o ficheiro $APK. Descompacte a pasta inteira."

ADB=$(command -v adb || true)
if [ -z "$ADB" ]; then
  ADB=./platform-tools/adb
  if [ ! -x "$ADB" ]; then
    case $(uname) in Darwin) os=darwin;; *) os=linux;; esac
    echo "A descarregar a ferramenta oficial da Google..."
    curl -fsSL -o ferramenta.zip "https://dl.google.com/android/repository/platform-tools-latest-$os.zip" \
      && unzip -qo ferramenta.zip && rm -f ferramenta.zip || fail "não foi possível descarregar. Verifique a Internet."
  fi
fi

phones=$("$ADB" devices | tr -d '\r' | awk 'NR>1 && NF')
case $phones in *unauthorized*) fail "desbloqueie o telemóvel, aceite \"Permitir depuração USB\" e corra de novo.";; esac
count=$(printf '%s' "$phones" | awk '$2=="device"' | wc -l | tr -d ' ')
[ "$count" = 0 ] && fail "não encontro o telemóvel. Verifique o cabo e a \"Depuração USB\"."
[ "$count" = 1 ] || fail "há mais do que um telemóvel ligado. Deixe só um."

sh_() { "$ADB" shell "$@" 2>&1 </dev/null | tr -d '\r'; }

echo "Telemóvel: $(sh_ getprop ro.product.manufacturer) $(sh_ getprop ro.product.model), Android $(sh_ getprop ro.build.version.release)"
echo
echo "Isto dá ao Guardião acesso às notificações do WhatsApp e do email."
read -r -p "A pessoa leu o consentimento e aceitou? Escreva sim: " answer
case $answer in sim|Sim|SIM) ;; *) fail "sem consentimento não se instala.";; esac

echo "A instalar..."
result=$("$ADB" install -r "$APK" 2>&1 </dev/null)
case $result in
  *Success*) ;;
  *UPDATE_INCOMPATIBLE*) fail "há uma versão de teste antiga. Desinstale o Guardião no telemóvel e corra de novo.";;
  *) fail "o telemóvel recusou a instalação: $result";;
esac

sdk=$(sh_ getprop ro.build.version.sdk)
[ "$sdk" -ge 33 ] && sh_ pm grant $PKG android.permission.POST_NOTIFICATIONS >/dev/null
sh_ appops set $PKG ACCESS_RESTRICTED_SETTINGS allow >/dev/null # se for preciso ligar à mão, o botão não fica cinzento
sh_ appops set $PKG SYSTEM_ALERT_WINDOW allow >/dev/null

# Confirma no próprio telemóvel, em vez de confiar nos comandos.
missing=0
check() { if [ "$2" = 1 ]; then echo "  [ligado]  $1"; else echo "  [FALTA]   $1"; missing=1; fi; }
has() { case $1 in *$2*) echo 1;; *) echo 0;; esac; }
echo
# Logo a seguir à instalação, o telemóvel pode ainda não conhecer a aplicação: repetir.
for _ in 1 2 3 4 5; do
  reply=$(sh_ cmd notification allow_listener $LISTENER)
  sleep 2
  reading=$(has "$(sh_ settings get secure enabled_notification_listeners)" "$PKG/")
  [ "$reading" = 1 ] && break
done
check "Ver as mensagens que chegam" "$reading"
[ "$reading" = 1 ] || echo "            $reply"
if [ "$sdk" -ge 33 ]; then
  check "Mostrar avisos" "$(has "$(sh_ dumpsys package $PKG | grep 'POST_NOTIFICATIONS: granted')" "granted=true")"
else
  check "Mostrar avisos" 1
fi
check "Aviso grande" "$(has "$(sh_ appops get $PKG SYSTEM_ALERT_WINDOW)" "allow")"

sh_ am start -n $PKG/.MainActivity >/dev/null
echo
[ $missing = 0 ] || fail "ligue o que falta no Guardião, que já está aberto no telemóvel."
echo "PRONTO. O Guardião está aberto no telemóvel. Siga o ficheiro LEIA-ME a partir do passo 5."
