# Imagens da marca: onde estão e como actualizá-las

> **Tudo isto é gerado** a partir dos SVG oficiais em `design/marca/` com `python3 scripts/gerar-identidade.py`
> (logos, ícone, ilustrações, padrão, splash nativo, imagem de partilha). Depois corre `python3 apps/mobile/scripts/gerar-icones.py`.
> Para trocar de logótipo basta substituir os SVG de `design/marca/` e voltar a correr os dois scripts.

Todas em `apps/mobile/src/assets/images/`. A arte-fonte (ilustrações, padrão, avatares, ícones de benefícios em versão original) está em `design/origem/`: o script lê de lá, por isso é idempotente.

| Ficheiro | Tamanho | Onde é usado |
|---|---|---|
| `logo-deeko-app-preto.png` | 2837×1053 (lockup «deeko. sport»), transparente | Marca no tema **claro** (`MarcaApp`, `EcraAbertura`), cartão de partilha e **splash nativo** |
| `logo-deeko-app-branco.png` | idem | Marca no tema **escuro** |
| `icone-app.png` | **1024×1024, opaco (sem transparência)** | Origem dos **ícones de lançamento** Android e iOS (monograma «d.» sobre #191919) |
| `marca-simbolo-preto/branco.png` | «deeko.» sem «sport» | Wordmark isolado |
| `ilustracao-*.png`, `icone-beneficio-*.png`, `padrao-quadrados-login.png`, `perfis/`, `galeria/` | — | Ilustrações e ícones dentro dos ecrãs |

## Trocar o logótipo dentro da app

Substitui os dois ficheiros `logo-deeko-app-*.png` **mantendo as mesmas dimensões** (ou actualiza `PROPORCAO_LOGO` = 0,3712, altura ÷ largura,
em `MarcaApp.js`, `EcraAbertura.js` e `FolhaExportarActividade.js`, senão o logótipo fica distorcido). Fundo transparente, margem justa.

## Trocar o ícone da app (ecrã inicial do telemóvel)

1. Substitui `icone-app.png` (1024×1024, **sem transparência** — a App Store rejeita ícones com canal alfa).
2. `pip install pillow` e `python3 apps/mobile/scripts/gerar-icones.py`.
3. Recompila a app.

O script gera os ícones Android clássicos (5 densidades, normal e redondo) e o ícone único do iOS. Para um ícone **adaptativo**
do Android 8+ (fundo e primeiro plano separados, melhor integração com os temas do sistema), usa o Image Asset Studio do
Android Studio (*File → New → Image Asset*).

## Trocar o splash nativo

Ver [`CONFIGURAR_SPLASH.md`](./CONFIGURAR_SPLASH.md) (comando `react-native-bootsplash generate`).

## Ícone da notificação (Android)

`apps/mobile/android/app/src/main/res/drawable/ic_notification.xml` — silhueta **branca** sobre transparente (o Android ignora as cores).
Ver [`CONFIGURAR_ACTIVIDADE_SEGUNDO_PLANO.md`](./CONFIGURAR_ACTIVIDADE_SEGUNDO_PLANO.md).
