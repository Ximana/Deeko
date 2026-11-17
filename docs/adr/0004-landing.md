# ADR 0004 — Site público (`apps/landing`) no mesmo site de Hosting dos links de partilha

**Estado:** aceite

## Contexto
A Deeko precisa de um site público (apresentação, planos, ajuda, parceiros e as páginas legais que as lojas exigem: privacidade, termos,
eliminação de conta). O domínio da app (`deeko.com`) já está ocupado por um site de Firebase Hosting (`partilha`) que serve
`/convite/**` e `/p/**` (reescritas para a Function `paginaPartilha`) e os ficheiros `/.well-known/*` dos deep links (Universal Links / App Links).
Um segundo site no mesmo domínio não é possível: **dois deploys no mesmo site sobrescrevem-se**, e o `.well-known` tem de continuar a ser servido da raiz.

## Decisão
- Novo app `apps/landing`: **Next.js + JavaScript + CSS puro**, exportado como estático — mesma pilha, ambientes e convenções do back-office.
- O site de Hosting `partilha` passa a servir `apps/landing/out` (`hosting.public` em `firebase/firebase.json`). As reescritas, os cabeçalhos e o `.well-known`
  **continuam definidos num só sítio** (`firebase/`); o landing só traz o conteúdo estático.
- `firebase/hosting-partilha/.well-known` continua a ser a **fonte única** dos ficheiros de deep links: `scripts/sincronizar-partilha.mjs` copia-os
  para o landing antes de cada build (também o `og-padrao.png`, imagem por omissão das pré-visualizações que a Function referencia).
- Um deploy = construir o landing + `firebase deploy --only hosting:partilha`. Os scripts `deploy:partilha:*` e o workflow do Firebase fazem os dois passos;
  `implementar-landing.yml` publica só o site.
- Só `prod` é indexável. O build de `prod` recusa-se a correr sem os dados legais e a confirmação de que o jurídico reviu os textos.
- O conteúdo (pontos, níveis, planos, reembolso) é copiado para `src/lib/` e **verificado por testes** contra o servidor e a app — o mesmo princípio dos ADR 0002 e 0003
  (geração e verificação, sem importar código entre partes).
- A marca chega ao landing pelo gerador existente (`packages/marca/gerar.js` ganha duas saídas).

## Alternativas rejeitadas
- **Landing noutro domínio/subdomínio** (`www.`): obriga a redireccionamentos, e a página de partilha e as lojas continuariam a apontar ao domínio nu.
- **Mover o `.well-known` para o landing**: duplicaria a fonte dos Team ID/SHA-256 e arriscaria quebrar os links se o landing falhasse um build.
- **Site dinâmico (Next com servidor)**: custo e superfície de ataque sem necessidade; o conteúdo é estático e os preços de referência são verificados em teste.

## Consequências
- ＋ Um domínio, um deploy, deep links intactos, nada duplicado à mão.
- ＋ O site nunca mostra regras de pontuação diferentes das do servidor sem a CI avisar.
- － Fazer deploy do `hosting:partilha` exige construir antes o landing (`out/` tem de existir); os scripts e a CI já o fazem.
- － Os preços do site são de **referência** (os reais vêm do Firestore, geridos no back-office); a página di-lo e o valor cobrado é sempre o do servidor.
- － `firebase/hosting-partilha/index.html`, `404.html` e `favicon.png` deixam de ser servidos (ficam como histórico; a marca ainda os actualiza). Podem ser apagados quando quiseres.
