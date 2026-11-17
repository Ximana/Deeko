#!/usr/bin/env python3
"""
Gera TODA a arte da identidade Deeko a partir dos SVG oficiais em design/marca/.

    pip install pillow numpy scipy cairosvg
    python3 scripts/gerar-identidade.py          # gera as imagens da app
    python3 apps/mobile/scripts/gerar-icones.py  # (depois) ícones Android/iOS a partir de icone-app.png

Gera em apps/mobile/src/assets/images/ (e nativos, back-office e partilha):
  logo-deeko-app-preto.png / -branco.png   lockup "deeko sport" (tema claro / escuro) - transparente
  marca-simbolo-preto.png / -branco.png    "deeko." sem "sport"
  icone-app.png                            1024x1024 opaco (monograma "d." sobre #191919)
  adaptive-foreground (android) e splash nativo (Android/iOS/assets)
  ilustracao-*.png, padrao-quadrados-login.png, perfis/*.png   recoloridos para o verde da marca

As cores vêm de packages/marca/marca.json.
"""
import io, os, re, glob, shutil
import numpy as np
from PIL import Image
import cairosvg
from scipy import ndimage

import json

RAIZ = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))  # raiz do monorepo
MOBILE = os.path.join(RAIZ, 'apps/mobile')
BACKOFFICE = os.path.join(RAIZ, 'apps/backoffice')
PARTILHA = os.path.join(RAIZ, 'firebase/hosting-partilha')
MARCA = os.path.join(RAIZ, 'design/marca')
ORIGEM = os.path.join(RAIZ, 'design/origem')  # arte-fonte (vermelho original), nunca alterada pelo script
IMG = os.path.join(MOBILE, 'src/assets/images')


def _hex(h):
    h = h.lstrip('#')
    return tuple(int(h[i:i + 2], 16) for i in (0, 2, 4))


# Cores: fonte única em packages/marca/marca.json
_marca = json.load(open(os.path.join(RAIZ, 'packages/marca/marca.json')))
VERDE = _hex(_marca['cores']['verde'])
PRETO = _hex(_marca['cores']['preto'])


def render_svg(nome, escala=4):
    s = open(os.path.join(MARCA, nome)).read().replace('width="100%" height="100%"', 'width="1080" height="1350"')
    png = cairosvg.svg2png(bytestring=s.encode(), scale=escala)
    return Image.open(io.BytesIO(png)).convert('RGBA')


def recortar(im):
    return im.crop(im.getchannel('A').getbbox())


def redimensionar(im, largura):
    return im.resize((largura, round(im.height * largura / im.width)), Image.LANCZOS)


def so_wordmark(lockup):
    """Corta o "sport" do lockup: fica "deeko." (primeiro bloco de linhas com alfa)."""
    a = np.array(lockup.getchannel('A')) > 8
    linhas = a.any(axis=1)
    fim, vazio = 0, False
    for y, v in enumerate(linhas):
        if not v and y > 5:
            fim = y
            break
    return recortar(lockup.crop((0, 0, lockup.width, fim)))


def logos():
    saida = {}
    for tom, ficheiro in (('preto', 'deeko_sport_black.svg'), ('branco', 'deeko_sport_white.svg')):
        lock = recortar(render_svg(ficheiro))
        wm = so_wordmark(lock)
        saida[tom] = (lock, wm)
        redimensionar(lock, 2400).save(f'{IMG}/logo-deeko-app-{tom}.png', optimize=True)
        redimensionar(wm, 2400).save(f'{IMG}/marca-simbolo-{tom}.png', optimize=True)
        print(tom, 'lockup', lock.size, 'proporção', round(lock.height / lock.width, 4), '| wordmark proporção', round(wm.height / wm.width, 4))
    return saida


def monograma(wm_branco, tamanho, fundo=PRETO, fracao=0.60):
    """"d." : primeira letra do wordmark branco + ponto verde, sobre `fundo`."""
    a = np.array(wm_branco)
    lab, n = ndimage.label(a[..., 3] > 40)
    objs = ndimage.find_objects(lab)
    por_x = sorted(range(n), key=lambda i: objs[i][1].start)
    verde = [i for i in range(n) if (lambda m: m[..., 1].mean() > 200 and m[..., 0].mean() < 180)(a[lab == i + 1])]
    ponto_i = verde[0]
    letras = [i for i in por_x if i != ponto_i]
    d, e = letras[0], letras[1]
    # mantém só os componentes "d" e ponto (posições relativas originais)
    mask = (lab == d + 1) | (lab == ponto_i + 1)
    ys, xs = np.where(mask)
    x0, x1, y0, y1 = xs.min(), xs.max(), ys.min(), ys.max()
    # ponto: colocado à direita do "d", alinhado pelo topo do x-height (topo do "e")
    ponto = objs[ponto_i]; ph, pw = ponto[0].stop - ponto[0].start, ponto[1].stop - ponto[1].start
    topo_x = objs[e][0].start
    d_dir = objs[d][1].stop
    gap = int(pw * 0.55)
    W = (d_dir - objs[d][1].start) + gap + pw
    H = objs[d][0].stop - objs[d][0].start
    tela = Image.new('RGBA', (W + 4, H + 4), (0, 0, 0, 0))
    dim = Image.fromarray(np.where((lab == d + 1)[..., None], a, 0).astype(np.uint8)).crop(
        (objs[d][1].start, objs[d][0].start, d_dir, objs[d][0].stop))
    tela.alpha_composite(dim, (2, 2))
    pim = Image.fromarray(np.where((lab == ponto_i + 1)[..., None], a, 0).astype(np.uint8)).crop(
        (ponto[1].start, ponto[0].start, ponto[1].stop, ponto[0].stop))
    tela.alpha_composite(pim, (2 + (d_dir - objs[d][1].start) + gap, 2 + (topo_x - objs[d][0].start)))
    tela = recortar(tela)
    alvo = int(tamanho * fracao)
    esc = alvo / max(tela.width, tela.height)
    tela = tela.resize((round(tela.width * esc), round(tela.height * esc)), Image.LANCZOS)
    base = Image.new('RGBA', (tamanho, tamanho), fundo + (255,))
    base.alpha_composite(tela, ((tamanho - tela.width) // 2, (tamanho - tela.height) // 2))
    return base, tela


def icone(saida):
    base, mono = monograma(saida['branco'][1], 1024)
    base.convert('RGB').save(f'{IMG}/icone-app.png', optimize=True)
    # primeiro plano do ícone adaptativo Android (108dp, zona segura central 66%): 432x432 -> 1024 equivalente
    fg, _ = monograma(saida['branco'][1], 1024, fundo=PRETO, fracao=0.42)
    fgt = Image.new('RGBA', (1024, 1024), (0, 0, 0, 0))
    m = np.array(fg.convert('RGBA'))
    # torna o fundo preto transparente (mantém letra branca e ponto verde)
    dist = np.abs(m[..., :3].astype(int) - np.array(PRETO)).sum(axis=2)
    m[..., 3] = np.clip(dist * 4, 0, 255).astype(np.uint8)
    Image.fromarray(m).save('/tmp/adaptive-foreground.png')
    print('ícone ok')


# ---- recolorir ilustrações (vermelho antigo -> verde da marca) ----
# Cada tom da escala vermelha antiga tem o seu equivalente na escala verde nova
# (a mesma correspondência de src/theme/cores.js). Os pixels de bordas
# (anti-aliasing) são "desmisturados" entre os dois tons mais próximos, para
# não aparecerem contornos de outra cor.
MAPA_TONS = [
    ((0xFB, 0xE2, 0xE3), (0xEE, 0xFF, 0xD6)),  # fundo do círculo
    ((0xE3, 0x1E, 0x24), (0x19, 0x19, 0x19)),  # figura principal  -> preto da marca
    ((0xBA, 0x19, 0x1E), (0x0C, 0x0C, 0x0C)),  # sombra da figura
    ((0x9A, 0x14, 0x18), (0x00, 0x00, 0x00)),  # detalhes escuros
    ((0xF7, 0xBC, 0xBD), (0xD6, 0xFF, 0x9F)),  # sombra no chão / tom claro (verde200)
    ((0xF8, 0xCB, 0xCC), (0xE2, 0xFF, 0xB8)),
    ((0xF1, 0x8E, 0x92), (0x7C, 0xFF, 0x07)),  # brilhos / destaques -> verde-lima
    ((0xC5, 0x51, 0x55), (0x4A, 0x4A, 0x4A)),
    ((0xFF, 0xFF, 0xFF), (0xFF, 0xFF, 0xFF)),
]


def recolorir_ilustracoes():
    src = np.array([p[0] for p in MAPA_TONS], float)
    dst = np.array([p[1] for p in MAPA_TONS], float)
    n = len(src)
    for f in glob.glob(f'{ORIGEM}/ilustracao-*.png'):
        a = np.array(Image.open(f).convert('RGBA')).astype(float)
        px = a[..., :3].reshape(-1, 3)
        melhor = np.full(len(px), np.inf)
        res = np.zeros_like(px)
        for i in range(n):
            for j in range(i, n):
                if i == j:
                    t = np.zeros(len(px))
                    d = px - src[i]
                else:
                    v = src[j] - src[i]
                    t = np.clip(((px - src[i]) @ v) / (v @ v), 0, 1)
                    d = px - (src[i] + t[:, None] * v)
                err = (d ** 2).sum(axis=1)
                m = err < melhor
                melhor[m] = err[m]
                res[m] = dst[i] + t[m][:, None] * (dst[j] - dst[i])
        a[..., :3] = np.clip(res, 0, 255).reshape(a[..., :3].shape)
        Image.fromarray(a.astype(np.uint8)).save(f'{IMG}/{os.path.basename(f)}', optimize=True)
    # padrão de quadrados (3 tons)
    f = f'{ORIGEM}/padrao-quadrados-login.png'
    a = np.array(Image.open(f).convert('RGBA'))
    sat = a[..., 1].astype(int)  # canal G: 0x98 / 0x50 / 0x00
    for cond, cor in ((sat > 0x70, (0xD6, 0xFF, 0x9F)), ((sat > 0x28) & (sat <= 0x70), (0xC0, 0xFF, 0x70)), (sat <= 0x28, VERDE)):
        m = cond & (a[..., 3] > 0)
        a[m, 0], a[m, 1], a[m, 2] = cor
    Image.fromarray(a).save(f'{IMG}/padrao-quadrados-login.png', optimize=True)


def recolorir_perfis():
    import colorsys
    os.makedirs(f'{IMG}/perfis', exist_ok=True)
    for f in glob.glob(f'{ORIGEM}/perfis/*.png'):
        a = np.array(Image.open(f).convert('RGBA')).astype(float)
        r, g, b = a[..., 0] / 255, a[..., 1] / 255, a[..., 2] / 255
        mx, mn = np.maximum(np.maximum(r, g), b), np.minimum(np.minimum(r, g), b)
        sat = (mx - mn) / np.maximum(mx, 1e-6)
        grey = (0.299 * r + 0.587 * g + 0.114 * b) * 255
        verm = sat > 0.25
        # cinzentos: neutros puros (sem o tom esverdeado antigo)
        for c in range(3):
            a[..., c] = np.where(verm, a[..., c], grey)
        # vermelhos: rodam para o verde-lima (matiz ~ 98°)
        if verm.any():
            h = np.full(sat.shape, 98 / 360)
            v = mx
            s = np.clip(sat * 0.95, 0, 1)
            i = np.floor(h * 6); f_ = h * 6 - i; p = v * (1 - s); q = v * (1 - f_ * s); t = v * (1 - (1 - f_) * s)
            # matiz 98° -> sector 1: (q, v, p)
            nr, ng, nb = q, v, p
            a[..., 0] = np.where(verm, nr * 255, a[..., 0]); a[..., 1] = np.where(verm, ng * 255, a[..., 1]); a[..., 2] = np.where(verm, nb * 255, a[..., 2])
        Image.fromarray(a.astype(np.uint8)).save(f, optimize=True)


def beneficios():
    """Ícones de benefícios (linhas brancas) -> preto da marca: vão sobre quadrados verde-lima."""
    for f in glob.glob(f'{ORIGEM}/icone-beneficio-*.png'):
        a = np.array(Image.open(f).convert('RGBA'))
        a[..., 0], a[..., 1], a[..., 2] = PRETO
        Image.fromarray(a).save(f'{IMG}/{os.path.basename(f)}', optimize=True)


def nativos(saida):
    """Splash nativo (fundo branco, lockup preto 160dp), imagem de partilha e primeiro plano adaptativo."""
    lock = saida['preto'][0]
    larg = 160  # dp
    alt = round(larg * lock.height / lock.width)
    # Android: tela quadrada de 288dp * densidade, logo centrado
    for dens, k in (('mdpi', 1), ('hdpi', 1.5), ('xhdpi', 2), ('xxhdpi', 3), ('xxxhdpi', 4)):
        t = round(288 * k)
        logo = lock.resize((round(larg * k), round(larg * k * lock.height / lock.width)), Image.LANCZOS)
        tela = Image.new('RGBA', (t, t), (0, 0, 0, 0))
        tela.alpha_composite(logo, ((t - logo.width) // 2, (t - logo.height) // 2))
        pasta = f'{MOBILE}/android/app/src/main/res/drawable-{dens}'
        os.makedirs(pasta, exist_ok=True)
        tela.save(f'{pasta}/bootsplash_logo.png', optimize=True)
    # iOS + referências do bootsplash
    for sufixo in ('3c0742', 'f3409b'):
        pasta = f'{MOBILE}/ios/deeko/Images.xcassets/BootSplashLogo-{sufixo}.imageset'
        for esc, nome in ((1, f'logo-{sufixo}.png'), (2, f'logo-{sufixo}@2x.png'), (3, f'logo-{sufixo}@3x.png')):
            lock.resize((larg * esc, alt * esc), Image.LANCZOS).save(f'{pasta}/{nome}', optimize=True)
    for pasta in (f'{MOBILE}/assets/bootsplash', f'{MOBILE}/src/assets/bootsplash'):
        for esc, nome in ((1, 'logo.png'), (1.5, 'logo@1,5x.png'), (2, 'logo@2x.png'), (3, 'logo@3x.png'), (4, 'logo@4x.png')):
            lock.resize((round(larg * esc), round(alt * esc)), Image.LANCZOS).save(f'{pasta}/{nome}', optimize=True)
        open(f'{pasta}/manifest.json', 'w').write('{\n  "background": "#ffffff",\n  "logo": {\n    "width": %d,\n    "height": %d\n  }\n}\n' % (larg, alt))
    print('splash nativo:', larg, 'x', alt, 'dp')
    # imagem de partilha (Open Graph)
    from PIL import ImageDraw, ImageFont
    og = Image.new('RGB', (1200, 630), (255, 255, 255))
    lg = redimensionar(lock, 560)
    og.paste(lg, ((1200 - lg.width) // 2, 150), lg)
    d = ImageDraw.Draw(og)
    fonte = ImageFont.truetype(f'{MOBILE}/src/assets/fonts/Manrope-Medium.otf', 36)
    txt = 'Corre, caminha e pedala. Ganha pontos.'
    w = d.textlength(txt, font=fonte)
    d.text(((1200 - w) / 2, 400), txt, font=fonte, fill=(0x4A, 0x4A, 0x4A))
    d.rectangle((0, 616, 1200, 630), fill=VERDE)
    og.save(f'{PARTILHA}/og-padrao.png', optimize=True)
    # primeiro plano adaptativo (Android 8+): guardado em design/android para o Image Asset Studio
    os.makedirs(f'{RAIZ}/design/android', exist_ok=True)
    shutil.copy('/tmp/adaptive-foreground.png', f'{RAIZ}/design/android/adaptive-foreground.png')
    # back-office (logos + favicon) e página de partilha (favicon)
    os.makedirs(f'{BACKOFFICE}/public', exist_ok=True)
    for tom in ('branco', 'preto'):
        redimensionar(saida[tom][0], 600).save(f'{BACKOFFICE}/public/logo-deeko-{tom}.png', optimize=True)
    ic = Image.open(f'{IMG}/icone-app.png').resize((256, 256), Image.LANCZOS)
    ic.save(f'{BACKOFFICE}/src/app/icon.png', optimize=True)
    ic.save(f'{PARTILHA}/favicon.png', optimize=True)


def main():
    saida = logos()
    icone(saida)
    recolorir_ilustracoes()
    recolorir_perfis()
    beneficios()
    nativos(saida)
    print('Arte gerada em', IMG)


if __name__ == '__main__':
    main()
