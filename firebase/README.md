# firebase/ - backend como código

Tudo o que corre no Firebase (projecto por ambiente: `dev`, `staging`, `prod` - ver `.firebaserc`):

| Pasta/ficheiro | O que é |
|---|---|
| `functions/` | Cloud Functions (Node 22). **Projecto autónomo** com o seu `package.json`/`package-lock.json` (o deploy do Firebase exige isso; por isso não entra em workspaces). |
| `hosting-partilha/` | Fonte do `.well-known` (deep links) e da imagem de partilha. O Hosting `partilha` serve `../apps/landing/out` (site público + `/convite/**` e `/p/**` → Function) |
| `firestore.rules` · `firestore.indexes.json` | Segurança e índices |
| `regras-tests/` | Testes das regras contra o emulador (precisa de Java) |
| `firebase.json` · `.firebaserc` | Configuração do CLI (corre os comandos **a partir desta pasta**) |
| `CONFIGURAR_FIREBASE.md` | Como criar os 3 projectos, ligar as apps, publicar o backend e criar o 1.º administrador |

## Antes do primeiro deploy
1. `npx firebase-tools login` (nesta pasta) e preencher `.firebaserc` (e o de `apps/backoffice/`) com os IDs reais.
2. Plano **Blaze** (ou, sem cartão, o **modo Spark**: ver `docs/MODO_SPARK.md`); Firestore criado no projecto (os ficheiros ficam no Cloudinary: ver `docs/CONFIGURAR_CLOUDINARY.md`).
3. Segredos das Functions por ambiente: `SMTP_URL`, `PAGAMENTOS_API_KEY`, `PAGAMENTOS_WEBHOOK_SEGREDO` (`npx firebase-tools functions:secrets:set <NOME> --project <alias>`) e `functions/.env.<alias>` (modelo `.env.example`).
4. Site de Hosting extra para o site público: `npx firebase-tools hosting:sites:create <id-do-site> --project <alias>` e `npx firebase-tools target:apply hosting partilha <id-do-site> --project <alias>`.

Passo a passo completo: [`CONFIGURAR_FIREBASE.md`](./CONFIGURAR_FIREBASE.md) e [`../docs/GUIA_COMPLETO_DEEKO.md`](../docs/GUIA_COMPLETO_DEEKO.md).

## Comandos (nesta pasta, ou da raiz com `npm run firebase -- <script>`)
```bash
npm ci && npm --prefix functions ci      # instalar
npm test                                  # regras no emulador
npm run test:functions                    # testes unitários das Functions (node --test)
npm run emuladores                        # emuladores locais (Auth, Firestore, Functions; precisa de JDK 21+)
npm run deploy:regras:dev                 # regras + índices
npm run deploy:funcoes:dev                # functions
npm run deploy:partilha:dev               # constrói apps/landing e publica o hosting + function paginaPartilha
```

## Contrato com os clientes
As funções *callable* são o contrato entre as Functions, a app e o back-office. O registo vive em
`packages/contratos/callables.json` e a CI falha se alguém renomear/remover uma função que um
cliente ainda chama (`node scripts/verificar-contratos.js` na raiz).

## Scripts de administração (`functions/scripts/`)
Correm com o Admin SDK (`GOOGLE_CLOUD_PROJECT=<id>` + `gcloud auth application-default login` ou `GOOGLE_APPLICATION_CREDENTIALS`), a partir de `firebase/functions`:

| Script | Para quê |
|---|---|
| `definirAdmin.js <email> [--papeis=…] [--remover]` | Dá/retira papéis de back-office. A conta tem de ter o **email verificado**. |
| `semearCatalogo.js` · `semearConquistas.js` · `semearRegrasPontuacao.js` | Dados iniciais (planos, conquistas, regras de pontos). Idempotentes. |
| `migrarSocial.js [--aplicar] [--ranking]` | Só para perfis criados antes da Fase 7. Não é necessário num projecto novo. |
| `enviarWebhookTeste.js <pagamentoId> <PAGO\|RECUSADO\|EXPIRADO>` | Envia um webhook de pagamento **assinado** (como o fornecedor faria) para experimentar o motor nos emuladores ou em teste (ver `docs/13. VALIDACAO_FASE11.md`). |
