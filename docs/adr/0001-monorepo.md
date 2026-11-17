# ADR 0001 — Um monorepo com apps, backend e pacotes (sem npm workspaces)

**Estado:** aceite

## Contexto
O Deeko tem três partes (app mobile, back-office Next.js, backend Firebase) que mudam **em conjunto**: uma callable, um
documento do Firestore ou uma regra tocam no servidor e nos clientes ao mesmo tempo. Já existiam testes de contrato que
leem o código das Functions a partir da app e do back-office. A raiz misturava ficheiros da app com os do Firebase.

## Decisão
Um único repositório:
`apps/mobile`, `apps/backoffice`, `firebase/` (functions, regras, hosting), `packages/` (marca, contratos), `design/`, `docs/`.
Cada parte é **autónoma** (o seu `package.json`, lockfile, testes e README); a raiz só orquestra (`npm run mobile -- …`).

## Porque NÃO usamos npm workspaces (nem Turborepo)
- **Functions:** o `firebase deploy` constrói a pasta `functions/` isoladamente (precisa do seu `package.json` + lockfile). Com hoisting
  das dependências para a raiz, o deploy parte-se.
- **React Native:** o Metro, o autolinking e o Gradle assumem `node_modules` junto da app; o *hoisting* em monorepo exige
  `watchFolders`/`nodeModulesPaths` e costuma dar erros difíceis.
- Com isso fora dos workspaces, sobrava só o back-office: o ganho (e o do Turborepo, que só vê workspaces) não compensa a complexidade.
- O que o Turborepo daria (correr só o que mudou) obtém-se com **filtros de caminhos na CI** (`.github/workflows/ci.yml`).
  Se um dia migrarmos a app para pnpm com `node-linker=hoisted`, adopta-se o Turborepo sem mexer na estrutura de pastas.

## Consequências
- ＋ Uma alteração transversal = um PR; a CI corre só as partes afectadas (e as que dependem delas: mudar `firebase/functions` volta a testar app e back-office).
- ＋ Código partilhado por **geração** (ADR 0002) e **verificação** (ADR 0003), não por importação em tempo de execução.
- － Várias instalações (`npm run instalar` faz tudo) e lockfiles separados.
