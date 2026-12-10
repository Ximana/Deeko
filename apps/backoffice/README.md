# Deeko Back-office

> **Monorepo:** esta pasta é `apps/backoffice`. Corre os comandos aqui dentro, ou da raiz com `npm run backoffice -- <script>`. As cores da marca vêm de `src/app/marca.gerada.css` (gerado de `packages/marca`; não editar). As Functions que este painel chama estão em `firebase/functions/` e o contrato em `packages/contratos/`.

Painel de administração da Deeko (Fase 5). **Next.js (App Router) + CSS puro**, exportado como site estático e servido pelo Firebase Hosting. Fala com o Firebase **só** por:

- **Leitura** do Firestore (as regras por papel decidem o que cada um vê);
- **Escrita** pelas Cloud Functions `admin*` (`../functions/admin/`), que validam, escrevem e **auditam** na mesma operação.

| Secção | Quem (papel) |
|---|---|
| Desafios, Conquistas, Regras de pontos, Planos e preços, **Subscrições e Publicidade (Fase 12)**, Ranking, **Notificações (Fase 8)**, Auditoria, Equipa | `admin` |
| Parceiros, Recompensas | `admin`, `parceiros` |
| Actividades sinalizadas, Denúncias, Utilizadores (consultar/desactivar) | `admin`, `moderador` |

**Notificações:** envia comunicados (a todos ou a um utilizador) para a lista in-app e o push da app, com motivo, auditoria e o histórico do alcance. As notificações automáticas (amizades, desafios, conquistas, actividades sinalizadas) vêm das Functions de cada módulo e cada pessoa escolhe o que recebe nas Definições da app. Ver [`../docs/10. VALIDACAO_FASE8.md`](<../docs/10. VALIDACAO_FASE8.md>).

**Subscrições (Fase 12):** estado de quem subscreveu (activas, a acabar, expiradas, canceladas) e cancelamento pela equipa (motivo obrigatório, auditado; não devolve dinheiro: reembolsos são em Pagamentos). **Publicidade:** campanhas da faixa «Publicite aqui!» da app (só uma de cada vez, a de menor ordem a decorrer). Ver [`../docs/14. VALIDACAO_FASE12.md`](<../docs/14. VALIDACAO_FASE12.md>).

O menu esconde o que não é teu, mas **a segurança está no servidor** (regras + Functions, que lêem os papéis ao vivo).

## Primeiro acesso (uma vez por ambiente)
O painel só deixa entrar quem tem um **papel**. O 1.º administrador cria-se por script (a conta tem de existir e ter o **email verificado**; contas criadas
na consola do Firebase **não** o têm — ver `firebase/CONFIGURAR_FIREBASE.md`, secção 17):
```bash
cd firebase/functions
GOOGLE_CLOUD_PROJECT=<id-do-projecto> node scripts/definirAdmin.js eu@exemplo.com     # PowerShell: $env:GOOGLE_CLOUD_PROJECT = "<id>"
```
Depois, termina sessão e volta a entrar no painel. Os outros papéis dão-se em **Equipa**. Antes disso: publicar regras, índices e Functions do ambiente
(`npm run firebase -- deploy:regras:<amb>` e `deploy:funcoes:<amb>`) e, no fim, **Pesquisa → reconstruir o índice**.

## Comandos

```bash
npm install
cp .env.example .env.dev             # um ficheiro por ambiente: .env.dev, .env.staging, .env.prod (valores da app Web do projecto Firebase)
npm run dev                          # http://localhost:3100  (usa .env.dev)
npm run dev:emuladores               # contra os emuladores (.env.emuladores; ver nota abaixo)
npm run build:staging                # gera out/ para staging
npm run deploy:staging               # build + firebase deploy --only hosting --project staging (site por omissão: <projecto>.web.app)
npm test                             # testes da lógica (node --test)
```

O ambiente é fixado **no build** (`scripts/com-ambiente.mjs`): cada deploy aponta a um só projecto Firebase, e o script recusa um `.env.prod` que declare outro ambiente. A faixa no topo mostra sempre o ambiente (vermelha em produção).

Guia de arranque e checklist de validação: [`../docs/7. VALIDACAO_FASE5.md`](<../docs/7. VALIDACAO_FASE5.md>).

## Notas
- **Dois `.firebaserc`:** este (`apps/backoffice/.firebaserc`) e `firebase/.firebaserc` são independentes. Preenche ambos com os mesmos IDs de projecto e **não renomeies os alias** `dev`, `staging`, `prod`.
- **Hosting:** o painel é publicado no **site por omissão** do projecto. O site público (`apps/landing`) usa outro site (*target* `partilha`): ver `firebase/CONFIGURAR_FIREBASE.md`, secção 16.
- **CORS:** em staging/prod define `BACKOFFICE_ORIGENS=https://<dominio-do-painel>` em `firebase/functions/.env.<ambiente>` e volta a publicar as Functions.
- **Emuladores:** o `.env.emuladores.example` usa o projecto `demo-deeko`; o ID de projecto dos emuladores tem de ser o mesmo (`firebase emulators:start --project demo-deeko`). Os emuladores arrancam com `npm run firebase -- emuladores` (precisa de JDK 21+).
- **Guia completo:** [`../../docs/GUIA_COMPLETO_DEEKO.md`](../../docs/GUIA_COMPLETO_DEEKO.md).
