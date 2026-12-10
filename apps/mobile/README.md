# Deeko (React Native)

> **Monorepo:** esta pasta é `apps/mobile`. Corre os comandos aqui dentro, ou da raiz com `npm run mobile -- <script>`. A app é autónoma (o seu `node_modules`); as cores da marca vêm de `src/theme/marca.gerada.js` (gerado de `packages/marca`; não editar). Visão geral: [README da raiz](../../README.md).

App mobile (React Native CLI puro, **sem Expo**, RN 0.74.5) para o Deeko — práticas de exercício (corrida, ciclismo, caminhada) com pontos,
níveis, desafios, componente social, comunidade (Matangas e eventos), loja de recompensas (Fezada) e subscrição.
O backend é o **Firebase** (Auth, Firestore, Functions, Messaging, App Check, Crashlytics, Analytics); os ficheiros multimédia (imagens, vídeos, comprovativos) ficam no **Cloudinary**.

> ✅ **Primeiros passos:** [`docs/GUIA_COMPLETO_DEEKO.md`](../../docs/GUIA_COMPLETO_DEEKO.md) (do zero à app a correr) · resumo da app: [`docs/COMO_CRIAR_E_CORRER.md`](../../docs/COMO_CRIAR_E_CORRER.md) ·
> Firebase: [`firebase/CONFIGURAR_FIREBASE.md`](../../firebase/CONFIGURAR_FIREBASE.md) · APK: [`docs/GERAR_APK.md`](../../docs/GERAR_APK.md)
>
> 🍎 **Login com a Apple (iOS):** [`docs/4. LOGIN_APPLE.md`](../../docs/4.%20LOGIN_APPLE.md) · **Login social:** [`docs/CONFIGURAR_LOGIN_SOCIAL.md`](../../docs/CONFIGURAR_LOGIN_SOCIAL.md)
>
> 🗺️ **Roadmap** (estado, fases e ordem de dependências): [`docs/0. ROADMAP.md`](../../docs/0.%20ROADMAP.md) · validações por fase: `docs/N. VALIDACAO_FASEn.md`

## Estado

O código das Fases 1 a 14 do roadmap está **implementado no repositório**, mas **nunca foi compilado nem executado em dispositivo real nem contra os emuladores
por quem o escreveu**: cada fase tem a sua checklist de validação em `docs/` (começa por [`docs/2. VALIDACAO_FASE1.md`](../../docs/2.%20VALIDACAO_FASE1.md)).
Espera corrigir pequenos erros no 1.º build.

## O que a app tem

- **Estrutura de projecto** por responsabilidades: `screens` / `navigation` / `components` / `services` / `context` / `theme` / `utils` / `config`.
- **Navegação**: introdução → login/registo → app principal com **bottom tab bar** (**Mbanje** — início, **Explorar**, **Pra cima deles** — desafios, **Fezada**, **Perfil**), cada separador com a sua pilha de ecrãs (dezenas de ecrãs).
- **Tema num único ficheiro** (`src/theme/cores.js`) — vermelho `#FF073A` + preto `#191919` + branco, design flat. Tema **claro/escuro** (`src/context/ContextoTema.js`): automático pelo sistema ou manual em Definições (guardado em `AsyncStorage`).
- **Autenticação e registo** sobre Firebase Auth: email/palavra-passe, **Google**, **Apple** (iOS), **SMS** e código por **email** (Cloud Function). Perfil no Firestore, **1 conta por NIF**.
- **Actividades por GPS real** com mapa **MapLibre + OpenFreeMap** (sem chave de API), registo em segundo plano (serviço em primeiro plano no Android + notificação persistente), mapas offline, fila persistente de sincronização.
- **Pontos, níveis e anti-fraude no servidor** (Cloud Functions): a app nunca credita pontos.
- **Desafios, conquistas e ranking**, **social** (amigos, perfis públicos, feed, denúncias), **Matangas e eventos** (gratuitos e pagos), **Fezada** (parceiros e recompensas), **subscrição**, **pagamentos Multicaixa**, **notificações** (in-app + push FCM com *deep link*), **pesquisa global**, **convites** e **links de partilha**.
- **Modo demonstração**: no ecrã de login, «Continuar sem conta (demo)» deixa navegar com dados de exemplo (`src/utils/dadosSimulados.js` e as variantes `*Demo` dos ecrãs), sem backend. Controlado por `MODO_DEMO_ACTIVO` em `src/config/firebase.js` — **põe `false` antes de publicar**.
- **Splash**: nativo (`react-native-bootsplash`) + animado em JS (`src/components/EcraAbertura.js`). Ver [`docs/CONFIGURAR_SPLASH.md`](../../docs/CONFIGURAR_SPLASH.md).
- **Actividade em curso em segundo plano**: [`docs/CONFIGURAR_ACTIVIDADE_SEGUNDO_PLANO.md`](../../docs/CONFIGURAR_ACTIVIDADE_SEGUNDO_PLANO.md).

## Pastas nativas, ambientes e marca

`android/` e `ios/` já estão no repositório (template oficial do RN 0.74.5, configurado para Firebase, Crashlytics, Google, permissões, ícones, fontes e splash).
O Android tem 3 *flavors* (`dev`, `staging`, `prod`, com `applicationId` `com.deeko.dev`, `com.deeko.staging`, `com.deeko`); o iOS escolhe o ambiente por `DEEKO_ENV`.

| Ambiente | Pacote Android | Ficheiro Firebase (Android) | Ficheiro Firebase (iOS) |
|---|---|---|---|
| `dev` | `com.deeko.dev` | `android/app/src/dev/google-services.json` | `ios/Firebase/dev/GoogleService-Info.plist` |
| `staging` | `com.deeko.staging` | `android/app/src/staging/google-services.json` | `ios/Firebase/staging/GoogleService-Info.plist` |
| `prod` | `com.deeko` | `android/app/src/prod/google-services.json` | `ios/Firebase/prod/GoogleService-Info.plist` |

(Há `*.example` em cada pasta. Os `google-services.json` / `GoogleService-Info.plist` modelo na raiz de `android/app/` e `ios/deeko/` têm marcadores `COLOCA-AQUI-…`.)

Os mapas, fontes (Manrope, `src/assets/fonts/LEIA-ME.md`) e a identidade visual estão documentados em [`docs/CONFIGURAR_MAPS.md`](../../docs/CONFIGURAR_MAPS.md) e [`docs/IDENTIDADE_VISUAL.md`](../../docs/IDENTIDADE_VISUAL.md).

## Como correr

Requisitos: Node 22, **JDK 17** (compilar o Android), Android Studio com SDK 35 / Build-Tools 35.0.0 / NDK 27.2.12479018, e (iOS) Xcode 15.x.

```bash
npm install --legacy-peer-deps          # (ou `npm run instalar` na raiz do monorepo)
npm run mobile -- firebase:verificar -- dev   # confirma a configuração Firebase do ambiente (ver CONFIGURAR_FIREBASE.md)
npm start                               # Metro

npm run mobile -- android:dev           # Android: dev | android:staging | android:prod
cd ios && bundle exec pod install && cd .. && npm run mobile -- ios:dev     # iOS (macOS)
```

Testes: `npm test` (app) · `npm run test:functions` · `npm run test:regras` (emulador do Firestore, precisa de JDK 21+) · `npm run lint` (da raiz).

> Sem o Firebase configurado a app **compila mas o login não funciona** (e o Android nem compila sem o `google-services.json` do flavor).
> Em emulador Android, a tua máquina é `10.0.2.2` (já configurado em `EMULADORES.HOST`, `src/config/firebase.js`).
> O ficheiro `.env` desta pasta (`API_URL=…`) é **legado** da antiga API REST e nenhum código o lê.

### Dados e backend

O backend é o **Firebase**; as regras de segurança e as Functions estão em `firebase/`. Com sessão real, os módulos leem e escrevem no Firestore / chamam as Functions
(`src/services/firebase/`); o **modo demo** usa dados de exemplo. Só o servidor credita pontos, valida actividades e processa pagamentos.
O cliente REST antigo (`services/api/`, `deeko-api`) **já foi removido**. A ordem de trabalho e o estado de cada módulo estão no [roadmap](../../docs/0.%20ROADMAP.md).

```
apps/mobile/src/config/ambientes.js       # dev / staging / prod: projectId, Web client ID, domínio dos links, App Check, telemetria
apps/mobile/src/config/firebase.js        # canais de verificação, região das Functions, modo demo, emuladores
apps/mobile/src/services/firebase/        # inicializacao, autenticacao, verificacao, perfil, appCheck, telemetria, actividades, pontos, social, pagamentos, ...
firebase/firestore.rules  # regras de segurança (npm run firebase -- deploy:regras:<ambiente>)
firebase/functions/                       # Cloud Functions
```

## Estrutura de pastas

```
apps/mobile/src/
  config/         # ambientes.js (por ambiente), firebase.js (opções), subscricao, publicidade
  theme/          # cores.js (ÚNICO ficheiro a editar para rebrand), tipografia.js, espacamento.js; marca.gerada.js é gerado
  context/        # Autenticacao, Tema, Actividades, ActividadeEmCurso, Publicacoes, Notificacoes, Subscricao
  navigation/     # NavegadorRaiz, NavegadorAutenticacao, NavegadorAbasPrincipal (bottom tabs) + 1 pilha por separador
  screens/        # Autenticacao, Inicio, Actividades, Desafios, Explorar (social/comunidade), Fezada, Perfil, Notificacoes, Pesquisa, Subscricao (pastas)
  components/     # Botao, Cartao, Avatar, BarraProgresso, Cabecalho, Icone, ItemLista, Selo, CampoTexto, MapaPercurso...
  services/       # firebase/ (Auth, Firestore, Functions...), actividades/ (fila, sincronização), social/, ligacoes, partilha, notificações
  utils/          # lógica pura e hooks (pontos, níveis, formatos...); dadosSimulados.js só para o modo demo
  assets/         # fontes, imagens, bootsplash
```

## Ecrãs (por separador)

- **Autenticação**: Introdução, Login, Registo (com verificação por SMS/email), Recuperar senha, actividade principal e objectivo.
- **Mbanje** (início): dashboard com pontos/nível, resumo da semana, desafios activos, feed e actividades recentes.
- **Explorar**: iniciar actividade com **mapa em directo**, resumo, detalhe, amigos, pedidos, Matangas/clubes e eventos (criar, inscrever, check-in, pagar), ranking, convidar.
- **Pra cima deles** (desafios): lista, detalhe, conquistas e níveis.
- **Fezada**: parceiros, loja de recompensas, carteira de pontos, resgates.
- **Perfil**: perfil, editar, definições (tema, privacidade, exportar dados), histórico de pontos, sessões activas, guardadas, bloqueados, alterar senha.
- **Notificações**, **Pesquisa global** e **Subscrição** (planos, pagamento, estado).

## Próximos passos

Ver o [roadmap](../../docs/0.%20ROADMAP.md): validar as fases 1–14 em dispositivo/emuladores (checklists em `docs/`), contratar o fornecedor real de pagamentos (T1) e a Fase 15 (endurecimento e lançamento).
Limpeza pendente (não é documentação): a dependência `axios` deste `package.json` **não é usada** em `src/` e as linhas `API_URL` dos `.env` são legado.
