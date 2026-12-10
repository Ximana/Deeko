#!/bin/sh
# Build Phase "[Deeko] Configurar Firebase (ambiente)".
#
# Escolhe o GoogleService-Info.plist do ambiente e prepara os URL schemes do Google
# Sign-In e do SMS (reCAPTCHA) a partir dele - assim não há valores copiados à mão
# que fiquem trocados entre ambientes.
#
# Ambiente: build setting DEEKO_ENV (dev | staging | prod; por omissão, dev).
#   Xcode:        Build Settings > User-Defined > DEEKO_ENV
#   Linha de cmd: xcodebuild ... DEEKO_ENV=staging
#   Ficheiro:     ios/Firebase/<DEEKO_ENV>/GoogleService-Info.plist
set -e

AMBIENTE="${DEEKO_ENV:-dev}"
ORIGEM="${SRCROOT}/Firebase/${AMBIENTE}/GoogleService-Info.plist"
APP="${BUILT_PRODUCTS_DIR}/${FULL_PRODUCT_NAME}"
INFO="${BUILT_PRODUCTS_DIR}/${INFOPLIST_PATH}"
PLISTBUDDY="/usr/libexec/PlistBuddy"

if [ ! -f "${ORIGEM}" ]; then
  echo "error: Falta ${ORIGEM}. Descarrega o GoogleService-Info.plist do projecto Firebase '${AMBIENTE}' (Consola > Definições do projecto > As tuas apps > iOS) e guarda-o nesse caminho. Ver CONFIGURAR_FIREBASE.md."
  exit 1
fi

# 1) O Firebase lê este ficheiro da raiz da app.
cp "${ORIGEM}" "${APP}/GoogleService-Info.plist"

# 2) URL schemes (precisam de estar no Info.plist da app):
#    - Google Sign-In:  REVERSED_CLIENT_ID
#    - SMS (reCAPTCHA): "Encoded App ID" = app-<GOOGLE_APP_ID com ':' trocado por '-'>
REVERSED_CLIENT_ID=$("${PLISTBUDDY}" -c "Print :REVERSED_CLIENT_ID" "${ORIGEM}" 2>/dev/null || true)
GOOGLE_APP_ID=$("${PLISTBUDDY}" -c "Print :GOOGLE_APP_ID" "${ORIGEM}")
APP_ID_CODIFICADO="app-$(echo "${GOOGLE_APP_ID}" | tr ':' '-')"

if [ -z "${REVERSED_CLIENT_ID}" ]; then
  echo "warning: O ${ORIGEM} não tem REVERSED_CLIENT_ID: o Google Sign-In não vai funcionar no iOS. Activa o provedor Google em Authentication e volta a descarregar o ficheiro."
fi

# O esquema próprio da app (deeko://, botão «Abrir na app» da página de partilha) TEM de se manter: o bloco
# CFBundleURLTypes é reconstruído de raiz (assim também não duplica entradas em builds incrementais).
BUNDLE_PLIST=$("${PLISTBUDDY}" -c "Print :BUNDLE_ID" "${ORIGEM}" 2>/dev/null || true)
if [ -n "${BUNDLE_PLIST}" ] && [ "${BUNDLE_PLIST}" != "${PRODUCT_BUNDLE_IDENTIFIER}" ]; then
  echo "warning: O GoogleService-Info.plist é de '${BUNDLE_PLIST}' mas a app é '${PRODUCT_BUNDLE_IDENTIFIER}'. Regista esse bundle id como app iOS no projecto Firebase e volta a descarregar o ficheiro (login Google/SMS podem falhar)."
fi

"${PLISTBUDDY}" -c "Delete :CFBundleURLTypes" "${INFO}" 2>/dev/null || true
"${PLISTBUDDY}" -c "Add :CFBundleURLTypes array" "${INFO}"

INDICE=0
for ESQUEMA in "deeko" "${REVERSED_CLIENT_ID}" "${APP_ID_CODIFICADO}"; do
  [ -z "${ESQUEMA}" ] && continue
  "${PLISTBUDDY}" -c "Add :CFBundleURLTypes:${INDICE} dict" "${INFO}"
  "${PLISTBUDDY}" -c "Add :CFBundleURLTypes:${INDICE}:CFBundleTypeRole string Editor" "${INFO}"
  "${PLISTBUDDY}" -c "Add :CFBundleURLTypes:${INDICE}:CFBundleURLSchemes array" "${INFO}"
  "${PLISTBUDDY}" -c "Add :CFBundleURLTypes:${INDICE}:CFBundleURLSchemes:0 string ${ESQUEMA}" "${INFO}"
  INDICE=$((INDICE + 1))
done

echo "Firebase: ambiente '${AMBIENTE}' (${GOOGLE_APP_ID})"
