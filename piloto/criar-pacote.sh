#!/bin/bash
# Cria piloto/build/guardiao-piloto.zip, assinado com a chave do piloto.
# A chave nunca vai para o repositório. Perdê-la obriga a reinstalar em todos os telemóveis.
# Uso: CHAVE=/caminho/guardiao-piloto.jks SENHA=... ANDROID_HOME=... piloto/criar-pacote.sh
set -euo pipefail
: "${CHAVE:?}" "${SENHA:?}" "${ANDROID_HOME:?}"
export SENHA
cd "$(dirname "$0")/.."
./gradlew -q :app:assemblePilot
out=piloto/build/guardiao-piloto
rm -rf piloto/build && mkdir -p $out
signer=$(ls -d "$ANDROID_HOME"/build-tools/*/apksigner | tail -1)
"$signer" sign --ks "$CHAVE" --ks-pass env:SENHA --out $out/guardiao.apk app/build/outputs/apk/pilot/app-pilot.apk
rm -f $out/guardiao.apk.idsig
"$signer" verify --print-certs $out/guardiao.apk | grep SHA-256
cp piloto/{instalar-mac.sh,instalar-windows.bat,instalar-windows.ps1,LEIA-ME.txt,consentimento.html} $out/
(cd piloto/build && zip -qr guardiao-piloto.zip guardiao-piloto)
echo piloto/build/guardiao-piloto.zip
