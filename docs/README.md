# Documentação

> Os caminhos nestes documentos são **relativos à raiz do monorepo** (`apps/mobile/src/…`, `firebase/functions/…`).
> Comandos: `npm run mobile -- <script>`, `npm run firebase -- <script>`… da raiz (ou `npm run <script>` dentro da pasta da parte).

## Visão geral e processo
- [COMO_TRABALHAR.md](./COMO_TRABALHAR.md) — branches, commits, CI, ambientes, releases, contratos entre partes
- [adr/](./adr/) — decisões de arquitectura (porquê monorepo, geração da marca, contratos, site público)
- [Site público](../apps/landing/README.md) — landing page, textos legais e como publicar · [Back-office](../apps/backoffice/README.md) · [App mobile](../apps/mobile/README.md)
- [IDENTIDADE_VISUAL.md](./IDENTIDADE_VISUAL.md) · [INSTRUCOES_IMAGENS.md](./INSTRUCOES_IMAGENS.md) · [LOGOTIPOS.md](./LOGOTIPOS.md)
- [RENOMEACAO_DEEKO.md](./RENOMEACAO_DEEKO.md) — rebrand RZN → Deeko e o que falta fazer no Firebase

## Primeiros passos
**[GUIA_COMPLETO_DEEKO.md](./GUIA_COMPLETO_DEEKO.md)** — do zero até ter a app, o back-office e a landing a correr (pré-requisitos, Firebase, deploy, 1.º administrador, emuladores, staging/produção, CI) ·
[COMO_CRIAR_E_CORRER.md](./COMO_CRIAR_E_CORRER.md) (resumo da app) · [Firebase](../firebase/CONFIGURAR_FIREBASE.md) (referência única) · [GERAR_APK](./GERAR_APK.md) · [ATUALIZACOES.md](./ATUALIZACOES.md) · [Alterações da última actualização](./ALTERACOES-ULTIMA-ATUALIZACAO.md)

## Configurações específicas
[Login social](./CONFIGURAR_LOGIN_SOCIAL.md) · [Login com a Apple](./4.%20LOGIN_APPLE.md) · [Mapas](./CONFIGURAR_MAPS.md) · [Splash](./CONFIGURAR_SPLASH.md) ·
[Actividade em segundo plano](./CONFIGURAR_ACTIVIDADE_SEGUNDO_PLANO.md) · [Exportar imagem](./CONFIGURAR_EXPORTAR_IMAGEM.md) · [Links de partilha](./LINKS_PARTILHA.md) ·
[Subscrição](./SUBSCRICAO.md) · [Publicidade](./PUBLICIDADE.md)

## Roadmap e validações por fase
[0. ROADMAP](./0.%20ROADMAP.md) e `N. VALIDACAO_FASEn.md` (fases 1–14).

## Mapa de caminhos (antes → agora)
| Antes (raiz única) | Agora |
|---|---|
| `src/`, `android/`, `ios/`, `__tests__/`, `app.json`, `.env` | `apps/mobile/…` |
| `backoffice/` | `apps/backoffice/` |
| `functions/` | `firebase/functions/` |
| `firestore.rules`, `firestore.indexes.json`, `firebase.json`, `.firebaserc`, `regras-tests/` | `firebase/…` |
| `partilha-web/` | `firebase/hosting-partilha/` (o site servido no domínio é agora `apps/landing`, ver ADR 0004) |
| `scripts/sincronizar-cores.js` | `packages/marca/gerar.js` |
| `scripts/gerar-icones.py`, `scripts/verificar-firebase.js` | `apps/mobile/scripts/…` |
| `npm run android:dev` | `npm run mobile -- android:dev` |
| `npm run firebase:regras:dev` | `npm run firebase -- deploy:regras:dev` |
| `npm run test:regras` · `test:functions` | igual (da raiz) |
