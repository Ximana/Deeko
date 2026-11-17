# Identidade visual Deeko

Fonte da verdade: os SVG oficiais em `design/marca/` e **um único ficheiro de cores da marca**: `packages/marca/marca.json`.
O tema da app (`apps/mobile/src/theme/cores.js`) importa-as do ficheiro gerado e acrescenta só os temas claro/escuro e as cores de interface.

## Cores da marca
| Token | Valor | Uso |
|---|---|---|
| `verde` / `primary` | **#7CFF07** | Botões, selos, barra de actividade, destaques, ícones sobre a barra preta |
| `preto` / `textOnPrimary` | **#191919** | Texto/ícones **sobre** o verde, fundo do tema escuro, texto principal do tema claro |
| `verde200` | #D6FF9F | Quadrado claro do padrão |
| `verde300` | #C0FF70 | Quadrado médio do padrão |
| `verde600` / `primaryText` (claro) | #2B8000 | Texto, ícones e bordas de acento **sobre fundo claro** (o verde-lima não tem contraste sobre branco) |
| `primaryText` (escuro) | #7CFF07 | Idem, sobre fundo escuro |

Regras de uso (já aplicadas em todos os ecrãs):
- Fundo preenchido com `primary` → texto/ícone com `cores.textOnPrimary` (nunca branco).
- Texto, ícone, spinner ou borda de acento sobre o fundo da app → `cores.primaryText`.
- Cores nunca "hardcoded" nos ecrãs: tudo via `useTema()`.

## Rebrand / ajuste rápido de cor
1. Edita `packages/marca/marca.json` (verde, preto, escala `verde*`, prefixo dos códigos).
2. `npm run marca:gerar` (na raiz) → regenera, **dentro de cada parte**:
   - `apps/mobile/src/theme/marca.gerada.js` (usado por `cores.js`)
   - `apps/backoffice/src/lib/marca.gerada.js` e `src/app/marca.gerada.css` (variáveis `--marca*`)
   - `firebase/functions/marca.gerada.js` (`COR_MARCA`, `CODIGO_PREFIXO`, página de partilha, notificações)
   - `colors.xml` (Android) e o ponto verde de `firebase/hosting-partilha/index.html`
3. Se mudaste logótipo ou cores das imagens: `npm run identidade:gerar`.
4. `npm run marca:verificar` (corre também na CI) confirma que nada ficou desactualizado.

Racional: [`adr/0002-marca-gerada.md`](./adr/0002-marca-gerada.md).

## Imagens geradas (`scripts/gerar-identidade.py`, idempotente)
Lê os SVG de `design/marca/` e a arte-fonte de `design/origem/` e escreve:
logos (lockup «deeko sport» e wordmark, preto e branco), ícone da app (monograma «d.»), ilustrações (recoloridas: preto + verde-lima sobre círculo verde claro),
padrão de quadrados, avatares, ícones de benefícios, splash nativo (Android/iOS), imagem de partilha (`firebase/hosting-partilha/og-padrao.png`),
logos e favicon do back-office. Depois, `apps/mobile/scripts/gerar-icones.py` cria os ícones de lançamento Android/iOS.
O primeiro plano do ícone adaptativo Android fica em `design/android/adaptive-foreground.png` (Image Asset Studio, fundo #191919).

## Onde estão as cores
`packages/marca/marca.json` (marca) → ficheiros gerados acima. Fundo branco do splash nativo: `apps/mobile/assets/bootsplash/manifest.json`.
