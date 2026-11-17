# Última actualização - resumo das alterações

## Antes de pôr em produção (deploy)
1. `firebase deploy --only firestore:rules,firestore:indexes` (novas preferências, campos opcionais da actividade, índices de `seguidores`; o índice demora alguns minutos a ficar activo).
2. `firebase deploy --only functions` (conquistas/planos personalizáveis, detalhes da publicação, localização, limpeza ao eliminar conta, fim da transferência).
3. Publicar a nova versão da app e do back-office.
4. Testes do emulador das regras (`firebase/regras-tests`) precisam do emulador Firestore: correr `npm --prefix firebase test` localmente.

## Resumo
- Planos: descrição, selo, preço antigo, benefícios (back-office + servidor + app).
- Conquistas/troféus: categoria, cor, mensagem, imagem, "surpresa"; guardam data e km no momento em que são ganhas.
- Pagamentos: só Multicaixa Express e referência (o servidor recusa novas transferências).
- Definições: exportar dados, consentimento, publicar actividades por omissão, partilhar localização, permissão do telemóvel.
- Eliminar conta: o servidor passa a apagar também as actividades (percurso GPS).
- Mapa: enquadra o percurso inteiro.
- Posts: distância, ritmo e tempo; detalhe completo ao tocar.
- Perfil: cabeçalho alinhado como o post, abas com a mesma fonte, lista de seguidores / a seguir.
- Terminar actividade: folha facultativa (descrição, foto/vídeo, dispositivos, dificuldade); guardada na actividade.
- Pausa manual: não conta distância nem percurso.
- Níveis: já dependiam só dos km.

## Limpeza de ficheiros obsoletos
Removidos (sem uso no código, nos testes nem nas configurações): `apps/mobile/src/services/api/` (cliente REST antigo, 9 ficheiros) e `apps/mobile/src/utils/{actividadeTextos,pessoasSimuladas,preferenciasFezada}.js`.
Por limpar à mão: dependência `axios` e linha `API_URL` dos `.env`, e menções a `services/api` no README e em alguns documentos.
