# Como trabalhamos (monorepo)

## Ramos e commits
- `main` protegida: só entra por PR com CI verde e revisão (CODEOWNERS). Ramos curtos: `feat/mobile-ranking`, `fix/functions-pontos`.
- **Conventional Commits** com âmbito: `feat(mobile): …`, `fix(functions): …`, `chore(deps): …`.
  Âmbitos: `mobile`, `backoffice`, `landing`, `functions`, `rules`, `hosting`, `marca`, `contratos`, `docs`, `ci`, `repo`, `deps`.
- Hooks (Husky, instalados por `npm install` na raiz): *pre-commit* corre ESLint nos ficheiros da app alterados e confirma marca/contratos; *commit-msg* valida o formato.

## O que a CI faz (por partes)
| Mudou… | Corre |
|---|---|
| qualquer coisa | `marca:verificar` + `contratos:verificar` (segundos) |
| `apps/mobile` | ESLint + Jest |
| `apps/backoffice` | testes + `next build` |
| `apps/landing` (ou o que ele confere: pontuação, convites, níveis e planos) | testes de paridade + `next build` + ficheiros essenciais em `out/` |
| `firebase/functions` | testes das Functions **e também** app e back-office (os testes deles leem as Functions) |
| regras/índices | testes das regras no emulador (Java) |
| push a `main` (mobile) | build Android de verificação (se existir o segredo `GOOGLE_SERVICES_DEV`) |

## Mexer na API (callables)
1. Muda `firebase/functions/…` e os clientes que a usam. 2. `npm run contratos:gerar` e inclui `packages/contratos/callables.json` no PR.
3. Ordem de deploy: **Functions → regras → clientes** (a app antiga continua a funcionar enquanto as Functions forem retrocompatíveis; remove funções só quando nenhuma versão publicada as chama).

## Mexer na marca
Edita `packages/marca/marca.json` → `npm run marca:gerar` → (se mudou o logótipo/cores das imagens) `npm run identidade:gerar`.

## Ambientes
`dev` · `staging` · `prod` (um projecto Firebase cada; ver `firebase/CONFIGURAR_FIREBASE.md` e, para pôr tudo a correr de raiz, `docs/GUIA_COMPLETO_DEEKO.md`). Segredos só em GitHub *Environments* / Secret Manager — nunca no repositório.
`google-services.json` e `GoogleService-Info.plist` reais podem ser versionados (não são segredos); chaves de assinatura, `.env.*` e contas de serviço **nunca**.

## Releases por parte (tags independentes)
| Parte | Tag | Workflow | Destino |
|---|---|---|---|
| App Android | `mobile-vX.Y.Z` | `distribuir-android.yml` | Firebase App Distribution (lojas: manual) |
| Back-office | `backoffice-vX.Y.Z` | `implementar-backoffice.yml` | Firebase Hosting `prod` |
| Site público | `landing-vX.Y.Z` | `implementar-landing.yml` | Hosting `partilha` (o domínio da app), `prod` |
| Backend | `firebase-vAAAA.M.N` | `implementar-firebase.yml` | regras + índices + Functions + hosting de partilha em `prod` |

`push` a `main` com alterações em `firebase/` publica em **staging**. `prod` exige aprovação (Required reviewers no ambiente).
A versão da app (`versionName`/`versionCode`) sobe em `apps/mobile/android/app/build.gradle` e no Xcode antes de marcar a tag `mobile-v…`.

## Dependências
Dependabot semanal por parte (agrupado por pasta). Não deixes envelhecer o React Native/Firebase: actualiza em PRs pequenos.
