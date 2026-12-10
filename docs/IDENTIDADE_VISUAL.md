# Identidade visual Deeko

Fonte da verdade: os SVG oficiais em `design/marca/` e **um único ficheiro de cores da marca**: `packages/marca/marca.json`.
O tema da app (`apps/mobile/src/theme/cores.js`) importa-as do ficheiro gerado e acrescenta só os temas claro/escuro e as cores de interface.

## Cores da marca (vermelho)
| Token | Valor | Uso |
|---|---|---|
| `primaria` / `primary` | **#FF073A** | Botões, selos, barra de actividade, ponto do logótipo, destaques |
| `sobrePrimaria` / `textOnPrimary` | **#FFFFFF** | Texto/ícones **sobre** o vermelho (em negrito: contraste 3,9:1) |
| `preto` | **#191919** | Fundo do tema escuro, texto principal do tema claro |
| `primaria200` | #FF9999 | Quadrado claro do padrão |
| `primaria300` | #FF5050 | Quadrado médio do padrão; texto/acento no tema escuro (5,5:1) |
| `primaria600` / `primaryText` (claro) | #D6002F | Texto, ícones e bordas de acento **sobre fundo claro** (5,4:1; o #FF073A sozinho não chega) |
| `primaria50/100/700/Escura` | #FFF0F3 / #FFE0E6 / #8F0020 / #3A0A14 | Fundos suaves, estados e fundo vermelho-escuro do tema escuro |

Regras de uso (já aplicadas em todos os ecrãs):
- Fundo preenchido com `primary` → texto/ícone com `cores.textOnPrimary` (branco).
- Texto, ícone, spinner ou borda de acento sobre o fundo da app → `cores.primaryText`.
- **Sucesso é neutro** (`success` = preto no claro, branco no escuro): o vermelho da marca é parecido com o de erro e não pode significar «ok».
- Cores nunca "hardcoded" nos ecrãs: tudo via `useTema()`.
- Folhas de referência oficiais: `design/marca/identidade-vermelha/`.

## Rebrand / ajuste rápido de cor
1. Edita `packages/marca/marca.json` (`primaria`, `preto`, `sobrePrimaria`, escala `primaria*`, prefixo dos códigos).
2. `npm run marca:gerar` (na raiz) → regenera, **dentro de cada parte**:
   - `apps/mobile/src/theme/marca.gerada.js` (usado por `cores.js`)
   - `apps/backoffice/src/lib/marca.gerada.js` e `src/app/marca.gerada.css` (variáveis `--marca*`)
   - `firebase/functions/marca.gerada.js` (`COR_MARCA`, `CODIGO_PREFIXO`, página de partilha, notificações)
   - `colors.xml` (Android) e o ponto vermelho de `firebase/hosting-partilha/index.html`
3. Se mudaste logótipo ou cores das imagens: `npm run identidade:gerar`.
4. `npm run marca:verificar` (corre também na CI) confirma que nada ficou desactualizado.

Racional: [`adr/0002-marca-gerada.md`](./adr/0002-marca-gerada.md).

## Imagens geradas (`scripts/gerar-identidade.py`, idempotente)
Lê os SVG de `design/marca/` e a arte-fonte de `design/origem/` e escreve:
logos (lockup «deeko sport» e wordmark, preto e branco), ícone da app (wordmark «deeko.» sobre preto), ilustrações (recoloridas para a paleta vermelha),
padrão de quadrados, avatares, ícones de benefícios, splash nativo (Android/iOS), imagem de partilha (`firebase/hosting-partilha/og-padrao.png`),
logos e favicon do back-office. Depois, `apps/mobile/scripts/gerar-icones.py` cria os ícones de lançamento Android/iOS.
O primeiro plano do ícone adaptativo Android fica em `design/android/adaptive-foreground.png` (Image Asset Studio, fundo #000000).

## Onde estão as cores
`packages/marca/marca.json` (marca) → ficheiros gerados acima. Fundo branco do splash nativo: `apps/mobile/assets/bootsplash/manifest.json`.
