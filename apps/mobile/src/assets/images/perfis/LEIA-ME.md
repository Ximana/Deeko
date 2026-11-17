# Fotos de perfil (estáticas)

Todas as fotos de perfil mostradas na app vêm **desta pasta** - não há imagens
automáticas de bancos de fotos/serviços externos, para a app representar as
pessoas reais do país.

- `padrao.png` - silhueta neutra, usada quando alguém não tem foto.
- `u2.png` … `u9.png` - placeholders das pessoas de demonstração (ver
  `pessoasDemo` em `src/utils/dadosSimulados.js`).

## Como actualizar
1. Substitui o ficheiro pelo da foto real **com o mesmo nome** (quadrada, 512×512 px é ideal).
2. Para uma pessoa nova: põe `uX.png` aqui e acrescenta uma linha em `index.js`
   (`uX: require('./uX.png')`) - o Metro só aceita `require` estáticos.
3. Com a API ligada, os utilizadores reais trazem o `avatarUrl` do servidor (URL)
   e o `<Avatar>` usa-o; estas imagens ficam só para os dados de demonstração.
