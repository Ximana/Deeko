# ADR 0003 — Contrato das callables registado e verificado na CI

**Estado:** aceite

## Contexto
As Cloud Functions *callable* são a API entre servidor e clientes. O erro típico num projecto Firebase é o cliente e o servidor discordarem
(função renomeada/removida, payload diferente) e só se descobrir em produção.

## Decisão
`packages/contratos/gerar.js`:
1. carrega `firebase/functions/index.js` com os módulos do Firebase *falsos* e descobre **todas** as callables exportadas (mesmo as criadas em ciclos);
2. procura nos clientes cada `chamar*('nome', …)` / `httpsCallable(…, 'nome')`;
3. falha se um cliente chama algo que o servidor não exporta e se `packages/contratos/callables.json` não corresponde ao estado real.

O ficheiro `callables.json` é versionado e está sob CODEOWNERS: mudar a API obriga a um diff **revisto**.

## Limites (honestidade)
Verifica **nomes** e quem os usa, não a forma dos payloads. Os testes existentes (`apps/*/…` leem `firebase/functions/…`) cobrem parte disso.
Próximo passo natural: esquemas (JSON Schema/TypeScript) por callable, gerados para app e back-office.
