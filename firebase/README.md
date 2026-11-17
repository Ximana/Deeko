# firebase/ - backend como código

Tudo o que corre no Firebase (projecto por ambiente: `dev`, `staging`, `prod` - ver `.firebaserc`):

| Pasta/ficheiro | O que é |
|---|---|
| `functions/` | Cloud Functions (Node 22). **Projecto autónomo** com o seu `package.json`/`package-lock.json` (o deploy do Firebase exige isso; por isso não entra em workspaces). |
| `hosting-partilha/` | Fonte do `.well-known` (deep links) e da imagem de partilha. O Hosting `partilha` serve `../apps/landing/out` (site público + `/convite/**` e `/p/**` → Function) |
| `firestore.rules` · `storage.rules` · `firestore.indexes.json` | Segurança e índices |
| `regras-tests/` | Testes das regras contra o emulador (precisa de Java) |
| `firebase.json` · `.firebaserc` | Configuração do CLI (corre os comandos **a partir desta pasta**) |
| `CONFIGURAR_FIREBASE.md` | Como criar os 3 projectos e ligar as apps |

## Comandos (nesta pasta, ou da raiz com `npm run firebase -- <script>`)
```bash
npm ci && npm --prefix functions ci      # instalar
npm test                                  # regras no emulador
npm run test:functions                    # testes unitários das Functions (node --test)
npm run emuladores                        # emuladores locais
npm run deploy:regras:dev                 # regras + índices + storage
npm run deploy:funcoes:dev                # functions
npm run deploy:partilha:dev               # constrói apps/landing e publica o hosting + function paginaPartilha
```

## Contrato com os clientes
As funções *callable* são o contrato entre as Functions, a app e o back-office. O registo vive em
`packages/contratos/callables.json` e a CI falha se alguém renomear/remover uma função que um
cliente ainda chama (`node scripts/verificar-contratos.js` na raiz).
