#!/usr/bin/env python3
"""
Gera os ícones de lançamento da app (Android e iOS) a partir de src/assets/images/icone-app.png.

    pip install pillow
    python3 scripts/gerar-icones.py

- Android: android/app/src/main/res/mipmap-*/ic_launcher.png e ic_launcher_round.png (5 densidades).
- iOS:     ios/deeko/Images.xcassets/AppIcon.appiconset (ícone único de 1024x1024, opaco).

O ícone de origem tem de ser 1024x1024 e SEM transparência (a App Store rejeita ícones com canal alfa).
Para um ícone adaptativo do Android (Android 8+, com fundo e primeiro plano separados), usa o
Image Asset Studio do Android Studio (File > New > Image Asset); este script gera só os ícones clássicos.
"""
import json
import os
import sys

from PIL import Image, ImageDraw

RAIZ = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
ORIGEM = os.path.join(RAIZ, 'src/assets/images/icone-app.png')
DENSIDADES = {'mdpi': 48, 'hdpi': 72, 'xhdpi': 96, 'xxhdpi': 144, 'xxxhdpi': 192}


def main():
    icone = Image.open(ORIGEM)
    if icone.size != (1024, 1024):
        sys.exit(f'{ORIGEM} tem de ser 1024x1024 (tem {icone.size}).')
    if icone.mode in ('RGBA', 'LA') and icone.getchannel('A').getextrema()[0] < 255:
        sys.exit('O ícone tem transparência: a App Store rejeita-o. Exporta-o sobre fundo opaco.')
    icone = icone.convert('RGB')

    for nome, px in DENSIDADES.items():
        pasta = os.path.join(RAIZ, f'android/app/src/main/res/mipmap-{nome}')
        os.makedirs(pasta, exist_ok=True)
        quadrado = icone.resize((px, px), Image.LANCZOS)
        quadrado.save(os.path.join(pasta, 'ic_launcher.png'), optimize=True)

        # Redondo: recorte circular com anti-aliasing (máscara a 4x e reduzida).
        mascara = Image.new('L', (px * 4, px * 4), 0)
        ImageDraw.Draw(mascara).ellipse((0, 0, px * 4 - 1, px * 4 - 1), fill=255)
        redondo = quadrado.convert('RGBA')
        redondo.putalpha(mascara.resize((px, px), Image.LANCZOS))
        redondo.save(os.path.join(pasta, 'ic_launcher_round.png'), optimize=True)

    pasta_ios = os.path.join(RAIZ, 'ios/deeko/Images.xcassets/AppIcon.appiconset')
    os.makedirs(pasta_ios, exist_ok=True)
    icone.save(os.path.join(pasta_ios, 'icon-1024.png'), optimize=True)
    with open(os.path.join(pasta_ios, 'Contents.json'), 'w') as f:
        json.dump(
            {
                'images': [{'filename': 'icon-1024.png', 'idiom': 'universal', 'platform': 'ios', 'size': '1024x1024'}],
                'info': {'author': 'xcode', 'version': 1},
            },
            f,
            indent=2,
        )
    print('Ícones Android e iOS gerados.')


if __name__ == '__main__':
    main()
