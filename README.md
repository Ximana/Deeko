# Deeko

Plataforma de desporto e exercício: **app mobile**, **site público**, **back-office web** e **backend Firebase**, num único repositório (monorepo).

```
deeko/
├── apps/
│   ├── mobile/            App React Native (Android/iOS) - src/, android/, ios/, __tests__/
│   ├── landing/           Site público: landing page, planos, ajuda e páginas legais (Next.js, estático)
│   └── backoffice/        Painel de administração (Next.js)
├── firebase/              Backend como código
│   ├── functions/         Cloud Functions (Node 22)
│   ├── hosting-partilha/  Fonte do .well-known (deep links) e da imagem de partilha; o site servido é o de apps/landing
│   ├── regras-tests/      Testes das regras (emulador)
│   ├── firestore.rules · firestore.indexes.json
│   └── firebase.json · .firebaserc
├── packages/
│   ├── marca/             FONTE ÚNICA das cores e constantes de marca → gera ficheiros para cada parte
│   └── contratos/         Registo + verificação das callables (API Functions ⇄ clientes)
├── design/                SVG oficiais da marca e arte-fonte
├── scripts/               Geração de imagens da identidade, utilitários do repositório
├── docs/                  Documentação (índice em docs/README.md) e decisões de arquitectura (docs/adr/)
└── .github/               CI por partes, deploys, Dependabot, CODEOWNERS
```

Cada parte instala, testa e compila **sozinha**; a raiz só orquestra. Porquê assim (e porque não usamos npm workspaces):
[`docs/adr/0001-monorepo.md`](./docs/adr/0001-monorepo.md).

## Começar
> 📘 **Primeira vez?** Segue o [**guia completo**](./docs/GUIA_COMPLETO_DEEKO.md): do computador vazio até à app, ao back-office e ao site a correr, com o Firebase configurado.

Requisitos: Node 22 (`nvm use`), JDK 17 + Android Studio com SDK 35 (app Android), Xcode 15 + CocoaPods (iOS, só macOS), JDK 21+ (emuladores do Firebase e testes das regras), Python 3 (só para regenerar imagens). O Firebase CLI não precisa de instalação global (`npx firebase-tools`).

```bash
npm run instalar                 # instala raiz + app + back-office + firebase + functions
npm run mobile -- start          # Metro  (e noutro terminal: npm run mobile -- android:dev)
npm run backoffice -- dev        # painel em http://localhost:3100
npm run landing -- dev           # site público em http://localhost:3200
npm run firebase -- emuladores   # emuladores locais
```
Guia completo: [`docs/GUIA_COMPLETO_DEEKO.md`](./docs/GUIA_COMPLETO_DEEKO.md) · App mobile: [`docs/COMO_CRIAR_E_CORRER.md`](./docs/COMO_CRIAR_E_CORRER.md) · Firebase (3 projectos): [`firebase/CONFIGURAR_FIREBASE.md`](./firebase/CONFIGURAR_FIREBASE.md) · APK: [`docs/GERAR_APK.md`](./docs/GERAR_APK.md).

## Comandos da raiz
| Comando | O que faz |
|---|---|
| `npm test` | marca + contratos + testes das Functions, do back-office, do site e da app |
| `npm run test:tudo` | o anterior + regras no emulador (precisa de Java) |
| `npm run mobile -- <script>` · `backoffice` · `landing` · `firebase` · `functions` | corre um script da parte indicada |
| `npm run marca:gerar` | propaga `packages/marca/marca.json` (cores, prefixo dos códigos) para app, back-office, site e Functions |
| `npm run contratos:gerar` | actualiza o registo das callables (depois de mudar a API das Functions) |
| `npm run identidade:gerar` | regenera logos, ícones, ilustrações, splash e imagem de partilha a partir de `design/` |
| `npm run verificar` | confirma que marca e contratos estão em dia (corre também na CI) |

## Como trabalhamos
Branches curtos a partir de `main`, PRs pequenos, **Conventional Commits** (`feat(mobile): …`, `fix(functions): …`), CI obrigatória,
CODEOWNERS, releases **por parte** com tags (`mobile-v1.2.0`, `backoffice-v0.4.0`, `landing-v0.1.0`, `firebase-v2026.11.1`).
Detalhes em [`docs/COMO_TRABALHAR.md`](./docs/COMO_TRABALHAR.md).
