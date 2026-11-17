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

## Comandos

```bash
npm install
cp .env.example .env.staging         # um ficheiro por ambiente: .env.dev, .env.staging, .env.prod
npm run dev                          # http://localhost:3100  (usa .env.dev)
npm run build:staging                # gera out/ para staging
npm run deploy:staging               # build + firebase deploy --only hosting --project staging
npm test                             # testes da lógica (node --test)
```

O ambiente é fixado **no build** (`scripts/com-ambiente.mjs`): cada deploy aponta a um só projecto Firebase, e o script recusa um `.env.prod` que declare outro ambiente. A faixa no topo mostra sempre o ambiente (vermelha em produção).

Guia de arranque e checklist de validação: [`../docs/7. VALIDACAO_FASE5.md`](<../docs/7. VALIDACAO_FASE5.md>).
