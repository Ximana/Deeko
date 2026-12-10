# Deeko Site público (landing)

> **Monorepo:** esta pasta é `apps/landing`. Corre os comandos aqui dentro, ou da raiz com `npm run landing -- <script>`. As cores vêm de `src/app/marca.gerada.css` (gerado de `packages/marca`; não editar). Porquê este app serve também os links de partilha: [`../../docs/adr/0004-landing.md`](../../docs/adr/0004-landing.md).

Site público da Deeko: **Next.js (App Router) + JavaScript + CSS puro**, como o back-office, exportado como site **estático** (`output: 'export'`) e servido pelo Firebase Hosting no domínio da app. Não fala com o Firebase e não tem segredos.

## Páginas
| Rota | Conteúdo |
|---|---|
| `/` | Herói com a **calculadora de pontos** (regras reais), passos, funcionalidades, níveis, Fezada, planos, FAQ |
| `/como-funciona/` · `/funcionalidades/` · `/planos/` | Regras de pontuação e limites · tudo o que a app tem · preços, benefícios e formas de pagamento |
| `/parceiros/` · `/ajuda/` · `/sobre/` · `/contactos/` | Parceiros e anunciantes · FAQ (com dados estruturados) · quem somos · contactos |
| `/privacidade/` · `/termos/` · `/reembolso/` · `/eliminar-conta/` | Textos legais. `/eliminar-conta/` serve de URL público de eliminação de conta (a Google Play pede-o) |
| `/convite/**` · `/p/**` · `/.well-known/*` | **Não são deste app**: o Hosting reencaminha para a Function `paginaPartilha` e serve os ficheiros de deep links |

## Comandos
```bash
npm install
npm run dev                  # http://localhost:3200  (usa .env.dev, se existir; não precisa de Firebase)
npm test                     # testes (node --test): paridade com o servidor e com a app
npm run build:dev|staging|prod   # gera out/
```
O ambiente é fixado **no build** (`scripts/com-ambiente.mjs`). O ficheiro `.env.<ambiente>` é **opcional** em dev/staging (ver `.env.example`). Só `prod` é indexável (`robots.txt` e `<meta robots>`); dev e staging pedem aos motores de pesquisa para não indexar.

## Antes de publicar em produção
`npm run build:prod` **recusa-se a correr** enquanto faltar (ver `.env.example`): o endereço do site, os emails de apoio e de privacidade, o nome, NIF e morada do titular, e `NEXT_PUBLIC_TEXTOS_LEGAIS_REVISTOS=true`.
Os textos de `src/lib/legal.js` são um **rascunho técnico** escrito a partir do comportamento real do sistema: o **jurídico tem de os rever** (roadmap D11; Lei n.º 22/11). Fora de produção as páginas mostram um aviso de rascunho.
Os botões das lojas aparecem como «Em breve» até definires `NEXT_PUBLIC_LINK_PLAY_STORE` / `NEXT_PUBLIC_LINK_APP_STORE`.

## Conteúdo que tem de acompanhar o produto
Tudo o que o site afirma vive em `src/lib/` e os testes falham se divergir da fonte:

| No site | Fonte da verdade | Teste |
|---|---|---|
| Pontos e limites (`pontos.js`) | `firebase/functions/pontuacao/regras.js` | `test/pontos.test.mjs` (a calculadora dá o mesmo que o servidor) |
| Recompensa de convites | `firebase/functions/convites/modelo.js` | idem |
| Níveis | `apps/mobile/src/utils/niveis.js` | `test/conteudo.test.mjs` |
| Planos de referência | `apps/mobile/src/config/subscricao.js` | idem |
| Prazo de reembolso | `apps/mobile/src/utils/subscricao.js` | idem |

Se mudares um benefício de `EM_BREVE` para `ACTIVO` na app, actualiza `BENEFICIOS` em `src/lib/conteudo.js`. Se mudares a marca: `npm run marca:gerar` na raiz.

## Deploy
**Uma vez por ambiente**, cria o site de Hosting extra e liga o *target* `partilha` (o site por omissão do projecto fica para o back-office):
```bash
cd firebase
npx firebase-tools hosting:sites:create <id-do-site> --project dev
npx firebase-tools target:apply hosting partilha <id-do-site> --project dev     # grava em firebase/.firebaserc (faz commit)
```
Sem isto, `deploy:partilha:<amb>` falha com «Hosting target partilha not configured». Detalhes: `firebase/CONFIGURAR_FIREBASE.md`, secção 16.

O site é o conteúdo do site de Hosting `partilha` (o domínio da app). `firebase/firebase.json` aponta `hosting.public` para `../apps/landing/out`, por isso:
```bash
npm run firebase -- deploy:partilha:staging      # constrói o site e publica hosting + paginaPartilha
```
Na CI: `implementar-landing.yml` (tag `landing-vX.Y.Z` → prod, ou manual) e o `implementar-firebase.yml` (que também constrói o site). Ambos lêem as variáveis de `vars.LANDING_ENV` (variável do ambiente no GitHub, **não** segredo: é o conteúdo do `.env.<ambiente>`).

`scripts/sincronizar-partilha.mjs` copia `firebase/hosting-partilha/.well-known` (e `og-padrao.png`) para `public/` antes de cada build, para o Team ID da Apple e os SHA-256 do Android terem **uma só fonte**.

**Guia completo:** [`../../docs/GUIA_COMPLETO_DEEKO.md`](../../docs/GUIA_COMPLETO_DEEKO.md).
