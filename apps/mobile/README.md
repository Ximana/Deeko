# Deeko (React Native)

> **Monorepo:** esta pasta é `apps/mobile`. Corre os comandos aqui dentro, ou da raiz com `npm run mobile -- <script>`. A app é autónoma (o seu `node_modules`); as cores da marca vêm de `src/theme/marca.gerada.js` (gerado de `packages/marca`; não editar). Visão geral: [README da raiz](../../README.md).

App mobile (React Native CLI puro, **sem Expo**) para o Deeko — práticas de
exercício (corrida, ciclismo, caminhada) com pontos, níveis, desafios,
componente social e loja de recompensas. O backend é o **Firebase** (Auth, Firestore,
Functions); os módulos de produto ainda correm sobre dados de exemplo — ver o roadmap.

> ✅ **Primeiros passos:** [`docs/COMO_CRIAR_E_CORRER.md`](../../docs/COMO_CRIAR_E_CORRER.md) · Firebase: [`CONFIGURAR_FIREBASE.md`](../../firebase/CONFIGURAR_FIREBASE.md) · Estado da Fase 1: [`docs/1. VALIDACAO_FASE1.md`](../../docs/2.%20VALIDACAO_FASE1.md) · Fase 2: [`docs/2. VALIDACAO_FASE2.md`](../../docs/3.%20VALIDACAO_FASE2.md)
>
> 🍎 **Login com a Apple (iOS):** [`docs/LOGIN_APPLE.md`](../../docs/4.%20LOGIN_APPLE.md) — instruções para o projecto, a conta Apple Developer e o Firebase
>
> 🗺️ **Roadmap de implementação** (estado actual, fases e ordem de dependências): [`docs/ROADMAP.md`](../../docs/0.%20ROADMAP.md)

## O que já está feito

- **Estrutura de projecto completa** seguindo boas práticas (screens /
  navigation / components / services / context / theme).
- **Navegação 100% funcional**: introdução → login/registo → app principal
  com **bottom tab bar** (Início, Actividades, Desafios, Social, Perfil), cada
  separador com a sua própria stack de ecrãs.
- **~28 ecrãs** já criados e navegáveis (ver lista abaixo).
- **Tema num único ficheiro** (`apps/mobile/src/theme/cores.js`) — só duas cores de
  marca (verde-lima #7CFF07 + preto #191919 + branco), design flat, sem bordas nem sombras exageradas.
- **Tema claro/escuro** já implementado (`apps/mobile/src/context/ContextoTema.js`) —
  troca automática consoante o sistema, ou manual no ecrã de Definições
  (secção "Aparência"), com a preferência guardada em `AsyncStorage`.
- **Splash screen funcional** (`apps/mobile/src/components/EcraAbertura.js`) — aparece
  com animação da marca enquanto a sessão é verificada, e fica no mínimo
  ~1.1s mesmo que a verificação seja instantânea. Funciona já, sem
  configuração; para eliminar o breve ecrã em branco do sistema antes disto
  (splash 100% nativo), ver [`docs/CONFIGURAR_SPLASH.md`](../../docs/CONFIGURAR_SPLASH.md).
- **Camada de serviços da API** (`apps/mobile/src/services/api`) já mapeada 1:1 às rotas
  reais do `deeko-api` (autenticação, utilizadores, actividades,
  gamificação, loja, social, pontos, notificações, convites) — pronta a
  ligar, só falta apontar o `API_URL` para o teu servidor.
- **Modo demonstração**: no ecrã de login existe um botão "Continuar sem
  conta (demo)" que permite navegar por toda a app sem teres o backend
  ligado (os ecrãs usam dados de exemplo em `apps/mobile/src/utils/dadosSimulados.js`).
  A sessão (demo ou real) fica guardada em `AsyncStorage`, por isso a app
  não volta ao login sempre que é reaberta.
- **Actividade em curso em segundo plano**: ao iniciar uma actividade, ela
  continua a contar tempo e a registar o percurso mesmo que o utilizador
  mude de separador, saia da app ou (no Android) a app seja fechada — com
  indicador flutuante na app e notificação persistente do telemóvel a
  levar de volta à actividade. Ver
  **[`docs/CONFIGURAR_ACTIVIDADE_SEGUNDO_PLANO.md`](../../docs/CONFIGURAR_ACTIVIDADE_SEGUNDO_PLANO.md)**.

## Pastas nativas, mapa e marca

As pastas **`apps/mobile/android/` e `apps/mobile/ios/` já estão no repositório** (geradas do template oficial do RN 0.74.5 e configuradas: Firebase,
permissões, ícones, fontes e splash), mas **ainda nunca foram compiladas** — o 1.º build pode pedir pequenas correcções (ver
[`docs/VALIDACAO_FASE1.md`](../../docs/2.%20VALIDACAO_FASE1.md)). O Android tem 3 *flavors* (`dev`, `staging`, `prod`) e o iOS escolhe o ambiente
por `DEEKO_ENV`.

A app usa mapas reais (`apps/mobile/src/components/MapaPercurso.js`) através do **MapLibre + OpenFreeMap** — gratuito, sem chave de API
([`docs/CONFIGURAR_MAPS.md`](../../docs/CONFIGURAR_MAPS.md)).

Do zero até à app a correr: [`docs/COMO_CRIAR_E_CORRER.md`](../../docs/COMO_CRIAR_E_CORRER.md).

## Como correr

```bash
npm install --legacy-peer-deps   # (ou `npm run instalar` na raiz do monorepo)
npm run mobile -- firebase:verificar   # confirma a configuração Firebase de cada ambiente (ver CONFIGURAR_FIREBASE.md)
npm start                    # Metro

npm run mobile -- android:dev          # Android: dev | android:staging | android:prod
cd ios && bundle exec pod install && cd .. && npm run mobile -- ios:dev     # iOS (macOS)
```

Testes: `npm test` (app) · `npm run test:functions` · `npm run test:regras` (emulador do Firestore, precisa de Java) · `npm run lint`.

> Em Android emulator, `localhost` não chega à tua máquina — usa
> `10.0.2.2` (já configurado por omissão em `apps/mobile/src/services/api/cliente.js`).

### Fonte

A fonte é a **Manrope** (5 pesos em `apps/mobile/src/assets/fonts`), já ligada no Android e no iOS — ver `apps/mobile/src/assets/fonts/LEIA-ME.md`.

### Dados e backend

O backend é o **Firebase**. Hoje só a conta e o perfil estão ligados; os restantes módulos (actividades, pontos, desafios,
social, clubes, eventos, loja, subscrição) usam dados de exemplo (`apps/mobile/src/utils/dadosSimulados.js`) ou armazenamento local, e vão
sendo migrados fase a fase — **a ordem está em [`docs/ROADMAP.md`](../../docs/0.%20ROADMAP.md)**. `apps/mobile/src/services/api/*` é o contrato REST antigo
(`deeko-api`): serve de especificação funcional do que reimplementar no Firebase (Anexo A do roadmap) e será removido no fim.
O `cliente.js` envia o ID token do Firebase aos pedidos que ainda o usem.

### Firebase (autenticação, registo e perfil)

`ContextoAutenticacao` usa Firebase Auth (email/palavra passe, Google e SMS) e
guarda o perfil no Firestore. **Passo a passo completo em
[`CONFIGURAR_FIREBASE.md`](../../firebase/CONFIGURAR_FIREBASE.md)** — sem esses passos a app
compila mas o login não funciona.

```
apps/mobile/src/config/ambientes.js       # dev / staging / prod: projectId, Web client ID, App Check, telemetria
apps/mobile/src/config/firebase.js        # canais de verificação, região das Functions, emuladores
apps/mobile/src/services/firebase/        # inicializacao, autenticacao, verificacao, perfil, appCheck, telemetria, erros
firebase/firestore.rules / firebase/storage.rules  # regras de segurança (npm run firebase:regras:<ambiente>)
firebase/functions/                    # Cloud Functions: verificação de email por código
```

## Estrutura de pastas

```
apps/mobile/src/
  theme/          # 🎨 cores.js (ÚNICO ficheiro a editar para rebrand), tipografia.js, espacamento.js
  context/        # ContextoAutenticacao (sessão Firebase, login/registo/logout, modo demo)
                  # ContextoTema (tema claro/escuro, hook useTema())
  navigation/     # NavegadorRaiz, NavegadorAutenticacao, NavegadorAbasPrincipal (bottom tabs) + 1 stack por separador
  screens/        # Autenticacao, Inicio, Actividades, Desafios, Social, Loja, Perfil, Notificacoes
  components/     # Botao, Cartao, Avatar, BarraProgresso, Cabecalho, Icone, ItemLista, Selo, CampoTexto...
  services/api/   # 1 ficheiro por módulo da API (axios), já mapeado às rotas reais
  services/firebase/ # Auth + Firestore + Functions (autenticação, registo, perfil)
  utils/          # dadosSimulados.js — dados de exemplo usados enquanto a API não está ligada
```

## Ecrãs incluídos

- **Autenticação**: Introdução, Login, Registo, Recuperar senha
- **Início**: dashboard com pontos/nível, resumo da semana, desafios activos, actividades recentes
- **Actividades**: lista + filtros, iniciar actividade, registo em directo com **mapa (MapLibre + OpenFreeMap)** (cronómetro, distância real por GPS), resumo, detalhe (com mapa do percurso)
- **Desafios**: lista, detalhe, conquistas, níveis, ranking
- **Social**: feed de amigos, lista de amigos, pedidos de amizade, perfil público, convidar amigos, ranking
- **Loja**: lista de recompensas, detalhe da recompensa, meus resgates
- **Perfil**: perfil, editar perfil, definições (inclui o interruptor de tema claro/escuro), histórico de pontos, sessões activas
- **Matanga e eventos** (Fase 9): descobrir/criar/editar Matangas, convites e pedidos de entrada, Kamones e papéis, código de convite, eventos gratuitos com vagas, inscrições (com ou sem aprovação), check-in por localização ou código e pontos de participação
- **Notificações**: lista em tempo real (Firestore), contador de não lidas, push (FCM) com *deep link* e preferências por tipo (Fase 8)

## Próximos passos

Ver **[`docs/ROADMAP.md`](../../docs/0.%20ROADMAP.md)**: a Fase 1 (plataforma) está implementada e à espera de validação em dispositivo
([`docs/VALIDACAO_FASE1.md`](../../docs/2.%20VALIDACAO_FASE1.md)); segue-se a Fase 2 (perfil e identidade) e, no caminho crítico,
as Fases 3 (actividades) e 4 (pontos validados no servidor).
