#!/bin/bash
# Compila a app iOS SEM assinatura (corre num Mac na nuvem: GitHub Actions ou Codemagic).
#
#   ./scripts/ios-build-sem-assinatura.sh <dev|staging|prod> <dispositivo|simulador> [bundle-id]
#
#   dispositivo -> build/Deeko-<amb>-sem-assinatura.ipa  (assinas depois com Sideloadly/AltStore, Apple ID gratuito)
#   simulador   -> build/Deeko-<amb>-simulador.zip       (corre em simuladores, ex.: Appetize.io no browser)
#
# Corre a partir de apps/mobile. Pressupõe `npm ci` e `bundle exec pod install` já feitos.
set -euo pipefail

AMBIENTE="${1:-dev}"
ALVO="${2:-dispositivo}"
BUNDLE_ID="${3:-com.deeko}"
PLIST="ios/Firebase/${AMBIENTE}/GoogleService-Info.plist"

[ -f "${PLIST}" ] || { echo "error: falta ${PLIST} (descarrega-o da consola Firebase do ambiente '${AMBIENTE}')."; exit 1; }
[ -d ios/deeko.xcworkspace ] || { echo "error: falta ios/deeko.xcworkspace: corre 'cd ios && bundle exec pod install'."; exit 1; }

COMUM=(
  -workspace ios/deeko.xcworkspace -scheme deeko -configuration Release
  -derivedDataPath build
  CODE_SIGNING_ALLOWED=NO CODE_SIGNING_REQUIRED=NO CODE_SIGN_IDENTITY=""
  DEEKO_ENV="${AMBIENTE}"
  DEEKO_BUNDLE_ID="${BUNDLE_ID}"
  DEEKO_ENTITLEMENTS=deeko/deekoSideload.entitlements
)

mkdir -p build
if [ "${ALVO}" = "simulador" ]; then
  xcodebuild "${COMUM[@]}" -sdk iphonesimulator -destination 'generic/platform=iOS Simulator' build
  ( cd build/Build/Products/Release-iphonesimulator && zip -qry "../../../Deeko-${AMBIENTE}-simulador.zip" deeko.app )
  echo "Gerado: build/Deeko-${AMBIENTE}-simulador.zip"
else
  xcodebuild "${COMUM[@]}" -sdk iphoneos -destination 'generic/platform=iOS' build
  rm -rf build/Payload && mkdir build/Payload
  cp -R build/Build/Products/Release-iphoneos/deeko.app build/Payload/
  ( cd build && zip -qry "Deeko-${AMBIENTE}-sem-assinatura.ipa" Payload )
  echo "Gerado: build/Deeko-${AMBIENTE}-sem-assinatura.ipa"
fi
