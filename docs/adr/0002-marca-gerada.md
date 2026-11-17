# ADR 0002 — Marca (cores e constantes) numa fonte única que gera ficheiros por parte

**Estado:** aceite

## Contexto
As cores viviam em cinco sítios (tema da app, CSS do back-office, Functions, `colors.xml`, página de partilha) sincronizados por um script;
o prefixo dos códigos (`DEEKO-…`) estava repetido na app, no back-office e nas Functions.

## Decisão
`packages/marca/marca.json` é a fonte. `packages/marca/gerar.js` escreve ficheiros `*.gerada.*` dentro de cada parte
(`apps/mobile/src/theme/marca.gerada.js`, `apps/backoffice/src/lib/marca.gerada.js` + `marca.gerada.css`, `firebase/functions/marca.gerada.js`) e
actualiza dois pontos pontuais (`colors.xml`, página estática). Os ficheiros gerados **são versionados**; a CI corre `gerar.js --verificar` e falha se estiverem desactualizados.

## Porquê gerar em vez de importar
O Metro não resolve código fora de `apps/mobile` sem configuração frágil, e o deploy das Functions só leva a sua pasta. Ficheiros gerados dentro de cada parte funcionam em ambos sem tocar na configuração.

## Fora do âmbito
Cores de interface (cinzentos, feedback) continuam no tema de cada parte; só a identidade (verde, preto, escala verde) e as constantes de negócio são partilhadas.
As imagens regeneram-se com `scripts/gerar-identidade.py`, que lê as cores deste mesmo ficheiro.
