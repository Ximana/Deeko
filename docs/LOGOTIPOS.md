# Logótipos de empresas, marcas e parceiros

Todas as telas desenham logótipos através de **um único componente**:
`apps/mobile/src/components/LogoMarca.js`.

```jsx
import { LogoMarca } from '../../components';
<LogoMarca marca={parceiro} size={44} />
```

Tamanhos sugeridos (`size`, em dp): 24–28 em selos/linhas pequenas, 44 em listas,
64–88 em destaques (detalhe do parceiro / recompensa).

## Padrão de exemplo
Quadrado arredondado na cor da marca (ou verde-lima da Deeko se não tiver cor), com um ícone desportivo
(`MaterialCommunityIcons`). Definido em cada marca (`apps/mobile/src/utils/dadosSimulados.js`):

```js
{
  id: 'p1', nome: 'FitStore', categoria: 'DESPORTO', logoUrl: null,
  descricao: '...',
  logo: { cor: '#E63946', icone: 'dumbbell' },
}
```

## Como acrescentar uma marca
1. Adiciona um objecto a `parceiros` (acima) com `cor` e `icone`.
2. Para recompensas, usa `parceiroId` com o `id` da marca.
3. Para eventos patrocinados, usa `patrocinado: true` e `patrocinadorId`.

## Como usar o logótipo real
Preenche `logoUrl` (URL ou ficheiro) — o `LogoMarca` passa a mostrar a imagem
(sobre fundo neutro, sem deformar) e ignora `logo`. Sem `logo.icone`, usa a
sigla do nome.

## Onde já é usado
Parceiros (lista e detalhe), Loja de recompensas, detalhe da recompensa,
as minhas trocas e eventos patrocinados (lista e detalhe).
