# Última actualização - resumo das alterações

## Actualização da documentação (18/11/2026)

Revisão completa da documentação para a pôr de acordo com o código (monorepo, Firebase em 3 ambientes, backoffice, landing). **Só documentação: nenhum
ficheiro de código ou configuração foi alterado.**

### Novo
- `docs/GUIA_COMPLETO_DEEKO.md` — guia de referência, do computador vazio até à app, ao back-office e à landing a correr: pré-requisitos, instalação, criação e
  configuração dos projectos no Firebase, ficheiros a editar, deploy, 1.º administrador, emuladores, staging/produção, APK, CI, checklist e problemas comuns.
- `docs/GERAR_APK.md` — passa a ser o guia de release Android (flavors, `keystore.properties`, `assemble<Ambiente>Release`/`bundle<Ambiente>Release`).

### Reescrito ou actualizado
- `README.md` (raiz), `docs/README.md` (índice), `apps/mobile/README.md` (sem referências à API REST removida; estado real), `apps/backoffice/README.md`, `apps/landing/README.md`, `firebase/README.md`.
- `firebase/CONFIGURAR_FIREBASE.md` — agora é a **referência única do Firebase**: acrescenta app Web, os 2 `.firebaserc`, os 3 segredos das Functions, pagamentos (§15),
  sites de Hosting e `target:apply` (§16), 1.º administrador / seeds / back-office (§17) e notas dos emuladores.
- `docs/COMO_CRIAR_E_CORRER.md` — Node 22, SDK 35, Build-Tools 35.0.0, NDK 27.2.12479018, JDK 17/21.
- `docs/CONFIGURAR_LOGIN_SOCIAL.md` — Google e Apple já estão implementados (antes dizia «Em breve»).
- `docs/CONFIGURAR_EXPORTAR_IMAGEM.md`, `docs/ATUALIZACOES.md`, `docs/LINKS_PARTILHA.md`, `docs/COMO_TRABALHAR.md`, `docs/RENOMEACAO_DEEKO.md`,
  `docs/2. VALIDACAO_FASE1.md`, `docs/7. VALIDACAO_FASE5.md`, `docs/0. ROADMAP.md` (nota de actualização e limpeza da API REST) — comandos, caminhos e versões corrigidos.
- `docs/1. CONFIGURAR_FIREBASE.md` — passou a ser um **ponteiro** para `firebase/CONFIGURAR_FIREBASE.md` (tinha uma versão desactualizada, de 1 só ambiente).

### A remover à mão
- `docs/GERAR_APK.md.md` (nome com extensão duplicada; substituído por `docs/GERAR_APK.md`): `git rm "docs/GERAR_APK.md.md"`.

### Pendente (não é documentação)
- `apps/mobile/package.json`: a dependência `axios` não é usada em `src/` (`npm --prefix apps/mobile uninstall axios --legacy-peer-deps` e commit do lock).
- `apps/mobile/.env` e `.env.example`: a linha `API_URL` é legado.
- `apps/mobile/android/gradle.properties`: apagar as linhas `MYAPP_UPLOAD_*` (têm palavras-passe e o `build.gradle` não as usa) e rever `apps/mobile/android/app/my-upload-key.keystore` (ver `docs/GUIA_COMPLETO_DEEKO.md`, Anexo D).
- O resumo e o estado das secções 2 e 4 de `docs/0. ROADMAP.md` continuam a ser os de 25/10/2026.

---

## Actualização anterior

### Antes de pôr em produção (deploy)
1. `firebase deploy --only firestore:rules,firestore:indexes` (novas preferências, campos opcionais da actividade, índices de `seguidores`; o índice demora alguns minutos a ficar activo).
2. `firebase deploy --only functions` (conquistas/planos personalizáveis, detalhes da publicação, localização, limpeza ao eliminar conta, fim da transferência).
3. Publicar a nova versão da app e do back-office.
4. Testes do emulador das regras (`firebase/regras-tests`) precisam do emulador Firestore: correr `npm --prefix firebase test` localmente.

### Resumo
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

### Limpeza de ficheiros obsoletos
Removidos (sem uso no código, nos testes nem nas configurações): `apps/mobile/src/services/api/` (cliente REST antigo, 9 ficheiros) e `apps/mobile/src/utils/{actividadeTextos,pessoasSimuladas,preferenciasFezada}.js`.
Por limpar à mão: dependência `axios` e linha `API_URL` dos `.env`, e menções a `services/api` no README e em alguns documentos.
