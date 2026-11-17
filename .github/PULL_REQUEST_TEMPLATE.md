## O quê e porquê
<!-- Resumo curto. Liga ao issue, se houver. -->

## Partes tocadas
- [ ] apps/mobile  - [ ] apps/backoffice  - [ ] firebase/functions  - [ ] regras/índices  - [ ] packages  - [ ] docs/CI

## Checklist
- [ ] Título no formato *Conventional Commits*: `feat(mobile): …`, `fix(functions): …`
- [ ] Testes novos/ajustados e a passar (a CI corre só as partes afectadas)
- [ ] Mudei uma callable ou o seu payload? Corri `npm run contratos:gerar` e incluí `packages/contratos/callables.json`
- [ ] Mudei cores/constantes de marca? Editei `packages/marca/marca.json` e corri `npm run marca:gerar`
- [ ] Mudei `firestore.rules`? Acrescentei/ajustei o teste em `firebase/regras-tests/`
- [ ] Deploy necessário (regras/functions/back-office)? Indiquei a ordem: Functions → regras → clientes
