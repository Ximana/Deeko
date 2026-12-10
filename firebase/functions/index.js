'use strict';
const { initializeApp } = require('firebase-admin/app');
const { getAuth } = require('firebase-admin/auth');
const { getFirestore } = require('firebase-admin/firestore');
const { onCall, onRequest } = require('firebase-functions/v2/https');
const { onDocumentCreated, onDocumentUpdated, onDocumentDeleted } = require('firebase-functions/v2/firestore');
const { onSchedule } = require('firebase-functions/v2/scheduler');
const { onDocumentWritten } = require('firebase-functions/v2/firestore');
const { defineSecret, defineString } = require('firebase-functions/params');
const nodemailer = require('nodemailer');
const { criarHandlers } = require('./handlers');
const { criarServico } = require('./pontuacao/servico');
const { criarHandlersPontos } = require('./pontuacao/handlers');
const { criarServicoAdmin } = require('./admin/servico');
const { criarHandlersAdmin } = require('./admin/handlers');
const { obterPapeis, exigirPermissao } = require('./admin/papeis');
const { criarServicoDesafios } = require('./desafios/servico');
const { criarServicoConquistas } = require('./desafios/conquistas');
const { criarHandlersDesafios } = require('./desafios/handlers');
const { criarServicoAmizades } = require('./social/amizades');
const { criarServicoPublicacoes } = require('./social/publicacoes');
const { criarServicoDenuncias } = require('./social/denuncias');
const { criarServicoRanking } = require('./social/ranking');
const { criarServicoPerfil } = require('./social/perfil');
const { criarLimpeza } = require('./social/limpeza');
const { criarHandlersSocial } = require('./social/handlers');
const { getMessaging } = require('firebase-admin/messaging');
const { criarServicoNotificacoes } = require('./notificacoes/servico');
const { criarGatilhos } = require('./notificacoes/gatilhos');
const { criarServicoMatangas } = require('./comunidade/matangas');
const { criarServicoEventos } = require('./comunidade/eventos');
const { criarLimpezaComunidade } = require('./comunidade/limpeza');
const { criarHandlersComunidade } = require('./comunidade/handlers');
const { criarServicoFezada } = require('./fezada/servico');
const { criarServicoOperadores } = require('./fezada/operadores');
const { criarHandlersFezada } = require('./fezada/handlers');
const { criarResolvedorPatrocinio } = require('./fezada/patrocinio');
const { criarServicoComunicados, criarHandlersComunicados } = require('./notificacoes/comunicados');
const { criarServicoPagamentos } = require('./pagamentos/servico');
const { criarOrigens } = require('./pagamentos/origens');
const { criarHandlersPagamentos } = require('./pagamentos/handlers');
const { criarServicoEventosPagos } = require('./eventospagos/servico');
const { criarHandlersEventosPagos } = require('./eventospagos/handlers');
const { escolherFornecedor } = require('./pagamentos/fornecedores');
const { criarServicoSubscricoes } = require('./subscricao/servico');
const { criarHandlersSubscricoes } = require('./subscricao/handlers');
const { criarServicoPesquisa } = require('./pesquisa/servico');
const { criarHandlersPesquisa } = require('./pesquisa/handlers');
const { criarServicoConvites } = require('./convites/servico');
const { criarHandlersConvites } = require('./convites/handlers');
const { criarServicoPartilha } = require('./partilha/servico');
const { criarHandlersPartilha } = require('./partilha/handlers');
const { criarAdaptadorCloudinary } = require('./cloudinary/adaptador');
const { criarServicoCloudinary } = require('./cloudinary/servico');
const { criarHandlersCloudinary } = require('./cloudinary/handlers');

initializeApp();

/**
 * Verificação de email por código de 6 dígitos (o Firebase Auth só envia links).
 * A lógica está em handlers.js (testável); aqui só se liga ao Firebase.
 *
 * Fluxo (ver src/services/firebase/verificacao.js na app):
 *   1. enviarCodigoEmail({ email })            -> gera o código e envia-o por email
 *   2. confirmarCodigoEmail({ email, codigo }) -> confirma (antes de a conta existir)
 *   3. marcarEmailVerificado()                 -> já com a conta criada, marca-a como verificada
 *
 * Configuração POR AMBIENTE (cada projecto Firebase tem a sua):
 *   firebase functions:secrets:set SMTP_URL --project <ambiente>
 *   functions/.env.<ambiente>:  EMAIL_REMETENTE=... e APPCHECK_OBRIGATORIO=true|false
 * (ver functions/.env.example e CONFIGURAR_FIREBASE.md)
 */
// Região das Functions. TEM de coincidir com FIREBASE.REGIAO_FUNCTIONS (app), NEXT_PUBLIC_FIREBASE_REGIAO (back-office) e com as
// rewrites de firebase.json. ATENÇÃO: `eur3` é uma localização do FIRESTORE (multi-região), não uma região de Functions: um deploy
// com `eur3` falha. `europe-west1` (Bélgica) serve com um Firestore em `eur3` ou `europe-west1`.
const REGIAO = 'europe-west1';
const SMTP_URL = defineSecret('SMTP_URL');
const EMAIL_REMETENTE = defineString('EMAIL_REMETENTE', { default: 'Deeko <nao-responder@deeko.com>' });

// App Check: quando `true`, a Function rejeita pedidos sem token válido (a app
// envia-o - ver src/services/firebase/appCheck.js). `enforceAppCheck` só aceita
// um booleano fixo (não um parâmetro), por isso lê-se de process.env, que o CLI
// preenche a partir de functions/.env.<ambiente> tanto no deploy como em runtime.
// Em dev fica desligado; em staging e prod deve estar ligado.
const opcoes = { region: REGIAO, enforceAppCheck: process.env.APPCHECK_OBRIGATORIO === 'true' };

const handlers = criarHandlers({
  db: getFirestore(),
  auth: getAuth(),
  enviarEmail: ({ para, codigo }) =>
    nodemailer.createTransport(SMTP_URL.value()).sendMail({
      from: EMAIL_REMETENTE.value(),
      to: para,
      subject: `O teu código Deeko: ${codigo}`,
      text: `O teu código de verificação é ${codigo}.\n\nExpira em 10 minutos. Se não foste tu, ignora esta mensagem.`,
      html: `<p>O teu código de verificação é</p><p style="font-size:28px;letter-spacing:6px"><b>${codigo}</b></p><p>Expira em 10 minutos. Se não foste tu, ignora esta mensagem.</p>`,
    }),
});

exports.enviarCodigoEmail = onCall({ ...opcoes, secrets: [SMTP_URL] }, handlers.enviarCodigoEmail);
exports.confirmarCodigoEmail = onCall(opcoes, handlers.confirmarCodigoEmail);
exports.marcarEmailVerificado = onCall(opcoes, handlers.marcarEmailVerificado);

// ---------------------------------------------------------------------------
// Fase 4 - pontos, níveis e anti-fraude no servidor (ver pontuacao/servico.js)
// ---------------------------------------------------------------------------
// Os triggers do Firestore têm de estar numa região compatível com a da base de dados
// (ver CONFIGURAR_FIREBASE.md): se a base for multi-região da Europa (eur3), `europe-west1` serve.
// Fase 10: actividades patrocinadas. Quem decide é `parceiros/{id}.patrocinio` (back-office); NUNCA se confia
// num campo enviado pelo telemóvel para decidir se uma actividade é patrocinada.
const patrocinio = criarResolvedorPatrocinio({ db: getFirestore() });
const servicoPontos = criarServico({
  db: getFirestore(),
  resolverPatrocinio: patrocinio.resolverPatrocinio,
});

// ---------------------------------------------------------------------------
// Fase 5 - back-office (ver admin/): papéis por custom claims, escrita SÓ por Functions, auditoria.
// ---------------------------------------------------------------------------
// Fase 6 - desafios e conquistas (ver desafios/): progresso incremental e bónus na mesma transacção do livro.
const servicoDesafios = criarServicoDesafios({ db: getFirestore(), servicoPontos });
const servicoConquistas = criarServicoConquistas({ db: getFirestore() });

const servicoAdmin = criarServicoAdmin({ db: getFirestore(), auth: getAuth(), servicoPontos, servicoDesafios });

const pontos = criarHandlersPontos({
  servico: servicoPontos,
  // Papéis confirmados AO VIVO no Firebase Auth (um token com a claim retirada vale até 1 h).
  autorizar: async (request, nivel) => {
    const ator = await obterPapeis(getAuth(), request);
    exigirPermissao(ator, nivel === 'admin' ? 'regras' : 'actividades');
    return ator;
  },
  auditar: servicoAdmin.auditar,
});

const opcoesTrigger = { region: REGIAO, retry: true, timeoutSeconds: 120 };

exports.aoCriarActividade = onDocumentCreated({ ...opcoesTrigger, document: 'actividades/{id}' }, pontos.aoCriarActividade);
exports.aoActualizarActividade = onDocumentUpdated({ ...opcoesTrigger, document: 'actividades/{id}' }, pontos.aoActualizarActividade);
exports.aoEliminarUtilizador = onDocumentDeleted({ ...opcoesTrigger, document: 'utilizadores/{uid}' }, pontos.aoEliminarUtilizador);
exports.varrerActividades = onSchedule(
  { region: REGIAO, schedule: 'every 10 minutes', timeZone: 'Africa/Luanda', timeoutSeconds: 300 },
  pontos.varrerActividades,
);

// ---------------------------------------------------------------------------
// Fase 6 - desafios (Babulo) e conquistas
// ---------------------------------------------------------------------------
const desafiosH = criarHandlersDesafios({ desafios: servicoDesafios, conquistas: servicoConquistas });

// Chamadas do utilizador (com App Check como as restantes).
exports.participarDesafio = onCall(opcoes, desafiosH.participarDesafio);
exports.sincronizarDesafio = onCall(opcoes, desafiosH.sincronizarDesafio);
// Depois de a Fase 4 validar (ou estornar) uma actividade, o documento muda e isto corre.
exports.desafiosAoAlterarActividade = onDocumentUpdated({ ...opcoesTrigger, document: 'actividades/{id}' }, desafiosH.aoActividadeAlterada);
exports.desafiosAoEliminarUtilizador = onDocumentDeleted({ ...opcoesTrigger, document: 'utilizadores/{uid}' }, desafiosH.aoEliminarUtilizador);

// Funções de administração (back-office web). SEM App Check: a web de administração não o tem (é
// um painel interno, protegido por login + papéis confirmados no servidor + auditoria). CORS
// restringível aos domínios do back-office com BACKOFFICE_ORIGENS (lista separada por vírgulas).
const origens = (process.env.BACKOFFICE_ORIGENS ?? '').split(',').map(o => o.trim()).filter(Boolean);
const opcoesAdmin = { region: REGIAO, cors: origens.length ? origens : true, timeoutSeconds: 60 };

exports.reavaliarActividade = onCall(opcoesAdmin, pontos.reavaliarActividade);
exports.auditarSaldoUtilizador = onCall(opcoesAdmin, pontos.auditarSaldoUtilizador);

const admin = criarHandlersAdmin({ auth: getAuth(), servico: servicoAdmin });
Object.entries(admin).forEach(([nome, handler]) => {
  exports[nome] = onCall(opcoesAdmin, handler);
});

// ---------------------------------------------------------------------------
// Fase 7 - social: amizades, perfil público, bloqueios, feed, interacções, denúncias, ranking
// ---------------------------------------------------------------------------
const bd = getFirestore();

// ---------------------------------------------------------------------------
// Ficheiros multimédia (imagens, vídeos, comprovativos): CLOUDINARY, em vez do Firebase Storage (ver cloudinary/ e
// docs/CONFIGURAR_CLOUDINARY.md). A app envia os ficheiros DIRECTAMENTE ao Cloudinary com uma assinatura que estas Functions
// só dão a quem tem permissão (as regras do antigo storage.rules vivem em cloudinary/servico.js).
// Configuração POR AMBIENTE (um «product environment» do Cloudinary por ambiente Firebase):
//   functions/.env.<ambiente>:  CLOUDINARY_CLOUD_NAME=...   CLOUDINARY_API_KEY=...
//   firebase functions:secrets:set CLOUDINARY_API_SECRET --project <ambiente>
// Todas as Functions que falam com o Cloudinary (assinar, confirmar, apagar, limpezas) declaram o segredo (`comCloudinary`).
// ---------------------------------------------------------------------------
const CLOUDINARY_API_SECRET = defineSecret('CLOUDINARY_API_SECRET');
const comCloudinary = opcoesBase => ({ ...opcoesBase, secrets: [...(opcoesBase.secrets ?? []), CLOUDINARY_API_SECRET] });
// Lido a cada chamada: os segredos só existem em runtime.
const lerSegredo = s => {
  try {
    return s.value();
  } catch {
    return '';
  }
};
const CLOUDINARY_CLOUD_NAME = process.env.CLOUDINARY_CLOUD_NAME ?? '';
const ficheiros = criarServicoCloudinary({
  db: bd,
  cloudinary: criarAdaptadorCloudinary({
    obterConfig: () => ({
      cloudName: process.env.CLOUDINARY_CLOUD_NAME,
      apiKey: process.env.CLOUDINARY_API_KEY,
      apiSecret: lerSegredo(CLOUDINARY_API_SECRET),
    }),
  }),
});
const cloudinaryH = criarHandlersCloudinary({ servico: ficheiros });
// Chamadas do utilizador (App Check como as restantes). `timeoutSeconds` curto: só assinam/conferem; o envio não passa por aqui.
['assinarUploadMidia', 'confirmarUploadMidia', 'apagarMidia'].forEach(nome => {
  exports[nome] = onCall(comCloudinary({ ...opcoes, timeoutSeconds: 60 }), cloudinaryH[nome]);
});
// `bucket` só é usado para apagar os ficheiros de publicações eliminadas (Cloudinary); `cloudName` para validar os URLs da mídia.
const publicacoesSvc = criarServicoPublicacoes({
  db: bd,
  bucket: ficheiros.bucket,
  cloudName: CLOUDINARY_CLOUD_NAME,
});
const amizadesSvc = criarServicoAmizades({
  db: bd,
  feed: { removerItensDoAutor: publicacoesSvc.removerItensDoAutor, preencherDeAutor: publicacoesSvc.preencherDeAutor },
});
const publicacoesComBloqueios = criarServicoPublicacoes({
  db: bd,
  bucket: ficheiros.bucket,
  haBloqueio: amizadesSvc.haBloqueio,
  cloudName: CLOUDINARY_CLOUD_NAME,
});
const social = criarHandlersSocial({
  amizades: amizadesSvc,
  publicacoes: publicacoesComBloqueios,
  denuncias: criarServicoDenuncias({ db: bd }),
  ranking: criarServicoRanking({ db: bd }),
  perfil: criarServicoPerfil({ db: bd }),
  limpeza: criarLimpeza({ db: bd, amizades: amizadesSvc, publicacoes: publicacoesComBloqueios, bucket: ficheiros.bucket }),
  autorizar: async (request, accao) => {
    const ator = await obterPapeis(getAuth(), request);
    exigirPermissao(ator, accao);
    return ator;
  },
  auditar: servicoAdmin.auditar,
});

// Chamadas do utilizador (App Check como as restantes).
['enviarPedidoAmizade', 'responderPedidoAmizade', 'cancelarPedidoAmizade', 'removerAmigo', 'seguirUtilizador',
  'deixarDeSeguirUtilizador', 'bloquearUtilizador', 'desbloquearUtilizador', 'procurarPessoas',
  'publicarActividade', 'publicarDica', 'partilharPublicacao', 'denunciar'].forEach(nome => {
  exports[nome] = onCall(opcoes, social[nome]);
});

// Back-office (sem App Check; papéis ao vivo + auditoria).
exports.adminModerarDenuncia = onCall(opcoesAdmin, social.adminModerarDenuncia);
exports.adminRecalcularRanking = onCall({ ...opcoesAdmin, timeoutSeconds: 300 }, social.adminRecalcularRanking);
exports.adminConferirRanking = onCall(opcoesAdmin, social.adminConferirRanking);

// Triggers.
exports.socialAoCriarPublicacao = onDocumentCreated({ ...opcoesTrigger, document: 'publicacoes/{id}' }, social.aoCriarPublicacao);
exports.socialAoAlterarPublicacao = onDocumentUpdated({ ...opcoesTrigger, document: 'publicacoes/{id}' }, social.aoAlterarPublicacao);
exports.socialAoApagarPublicacao = onDocumentDeleted(comCloudinary({ ...opcoesTrigger, document: 'publicacoes/{id}' }), social.aoApagarPublicacao);
exports.socialAoAlterarReaccao = onDocumentWritten({ ...opcoesTrigger, document: 'publicacoes/{id}/reaccoes/{uid}' }, social.aoAlterarInteraccao);
exports.socialAoAlterarComentario = onDocumentWritten({ ...opcoesTrigger, document: 'publicacoes/{id}/comentarios/{cid}' }, social.aoAlterarInteraccao);
exports.socialAoAlterarPerfilPublico = onDocumentWritten({ ...opcoesTrigger, document: 'perfisPublicos/{uid}' }, social.aoAlterarPerfilPublico);
exports.socialAoAlterarUtilizador = onDocumentWritten({ ...opcoesTrigger, document: 'utilizadores/{uid}' }, social.aoAlterarUtilizador);
exports.socialAoAlterarActividade = onDocumentUpdated({ ...opcoesTrigger, document: 'actividades/{id}' }, social.aoAlterarActividadeSocial);
exports.socialAoEliminarUtilizador = onDocumentDeleted(comCloudinary({ ...opcoesTrigger, timeoutSeconds: 540, document: 'utilizadores/{uid}' }), social.aoEliminarUtilizador);

// Ranking (D9): semanal e mensal de hora a hora; o geral lê todo o livro, por isso corre uma vez por dia.
exports.socialActualizarRankings = onSchedule({ region: REGIAO, schedule: 'every 60 minutes', timeZone: 'Africa/Luanda', timeoutSeconds: 540 }, social.actualizarRankings);
exports.socialActualizarRankingGeral = onSchedule({ region: REGIAO, schedule: 'every day 03:30', timeZone: 'Africa/Luanda', timeoutSeconds: 540 }, social.actualizarRankingGeral);

// ---------------------------------------------------------------------------
// Fase 11 - o MOTOR de pagamentos cria-se aqui, antes dos eventos: os eventos pagos (Fase 13) cancelam pagamentos e pedem reembolsos
// por ele, e a sua origem EVENTO reserva a vaga na mesma transacção que cria o pagamento. Os handlers e as exportações ficam mais abaixo.
// Segredos no Secret Manager, por ambiente:
//   firebase functions:secrets:set PAGAMENTOS_API_KEY --project <ambiente>
//   firebase functions:secrets:set PAGAMENTOS_WEBHOOK_SEGREDO --project <ambiente>
// Configuração não secreta em functions/.env.<ambiente> (ver functions/.env.example). Dados bancários: SÓ aqui, nunca na app.
const PAGAMENTOS_API_KEY = defineSecret('PAGAMENTOS_API_KEY');
const PAGAMENTOS_WEBHOOK_SEGREDO = defineSecret('PAGAMENTOS_WEBHOOK_SEGREDO');
// O Cloudinary também: os comprovativos (ficheiros privados) são verificados/lidos/apagados pelo motor de pagamentos.
const segredosPagamentos = [PAGAMENTOS_API_KEY, PAGAMENTOS_WEBHOOK_SEGREDO, CLOUDINARY_API_SECRET];
const pagamentosSvc = criarServicoPagamentos({
  db: bd,
  // Lido a cada chamada: os segredos só existem em runtime e a configuração pode mudar entre deploys.
  obterFornecedor: () => escolherFornecedor({
    fornecedor: process.env.PAGAMENTOS_FORNECEDOR,
    ambiente: process.env.PAGAMENTOS_AMBIENTE,
    urlBase: process.env.PAGAMENTOS_URL_BASE,
    entidade: process.env.PAGAMENTOS_ENTIDADE,
    apiKey: lerSegredo(PAGAMENTOS_API_KEY),
    segredoWebhook: lerSegredo(PAGAMENTOS_WEBHOOK_SEGREDO),
  }),
  origens: criarOrigens({ db: bd, haBloqueio: amizadesSvc.haBloqueio }),
  config: () => ({ banco: process.env.PAGAMENTOS_BANCO, titular: process.env.PAGAMENTOS_TITULAR, iban: process.env.PAGAMENTOS_IBAN }),
  // Comprovativos: ficheiros PRIVADOS no Cloudinary (verificar tamanho/tipo, URL temporário para a equipa, apagar).
  armazenamento: ficheiros.armazenamentoPagamentos,
});


// Fase 9 - Matanga (clubes) e eventos (gratuitos; pagos na Fase 13) (ver comunidade/). Os serviços criam-se ANTES das notificações:
// os lembretes de eventos precisam do serviço de eventos.
// ---------------------------------------------------------------------------
const bucketPadrao = ficheiros.bucket;
const matangasSvc = criarServicoMatangas({ db: bd, haBloqueio: amizadesSvc.haBloqueio, bucket: bucketPadrao, cloudName: CLOUDINARY_CLOUD_NAME });
const eventosSvc = criarServicoEventos({ db: bd, servicoPontos, haBloqueio: amizadesSvc.haBloqueio, bucket: bucketPadrao, cloudName: CLOUDINARY_CLOUD_NAME, pagamentos: pagamentosSvc });
const limpezaComunidade = criarLimpezaComunidade({ db: bd, matangas: matangasSvc, eventos: eventosSvc });

// ---------------------------------------------------------------------------
// Fase 8 - notificações push (FCM) e lista in-app (ver notificacoes/)
// ---------------------------------------------------------------------------
// Cada gatilho olha só para o evento do módulo respectivo (os módulos não conhecem as notificações).
// Preferências por tipo, vários dispositivos e limpeza de tokens: ver notificacoes/servico.js.
const servicoNotificacoes = criarServicoNotificacoes({ db: bd, messaging: getMessaging() });
const fezadaSvc = criarServicoFezada({ db: bd, servicoPontos });
const subscricoesSvc = criarServicoSubscricoes({ db: bd });
const gatilhos = criarGatilhos({ db: bd, notificacoes: servicoNotificacoes, haBloqueio: amizadesSvc.haBloqueio, eventos: eventosSvc, fezada: fezadaSvc, subscricoes: subscricoesSvc });

// Fase 7: amizades, actividade de amigos, reacções e dicas.
exports.notificacoesAoEscreverPedidoAmizade = onDocumentWritten({ ...opcoesTrigger, document: 'pedidosAmizade/{id}' }, gatilhos.aoPedidoAmizadeEscrito);
exports.notificacoesAoCriarAmizade = onDocumentCreated({ ...opcoesTrigger, document: 'amizades/{id}' }, gatilhos.aoCriarAmizade);
exports.notificacoesAoCriarPublicacao = onDocumentCreated({ ...opcoesTrigger, timeoutSeconds: 300, document: 'publicacoes/{id}' }, gatilhos.aoCriarPublicacao);
exports.notificacoesAoCriarReaccao = onDocumentCreated({ ...opcoesTrigger, document: 'publicacoes/{id}/reaccoes/{uid}' }, gatilhos.aoCriarReaccao);
exports.notificacoesAoCriarComentario = onDocumentCreated({ ...opcoesTrigger, document: 'publicacoes/{id}/comentarios/{cid}' }, gatilhos.aoCriarComentario);
// Fase 6: desafio concluído e conquista nova.
exports.notificacoesAoActualizarParticipacao = onDocumentUpdated({ ...opcoesTrigger, document: 'desafios/{id}/participantes/{uid}' }, gatilhos.aoActualizarParticipacao);
exports.notificacoesAoCriarConquista = onDocumentCreated({ ...opcoesTrigger, document: 'utilizadores/{uid}/conquistas/{cid}' }, gatilhos.aoCriarConquista);
// Fase 4: actividade sinalizada (com motivo) ou aprovada na revisão.
exports.notificacoesAoAlterarActividade = onDocumentUpdated({ ...opcoesTrigger, document: 'actividades/{id}' }, gatilhos.aoAlterarActividade);
// Fase 9: convite / pedido de entrada na Matanga, pedido aceite, evento cancelado ou alterado, inscrição aprovada, presença, lembretes.
exports.notificacoesAoCriarPedidoMatanga = onDocumentCreated({ ...opcoesTrigger, document: 'matangas/{id}/pedidos/{uid}' }, gatilhos.aoCriarPedidoMatanga);
exports.notificacoesAoCriarKamone = onDocumentCreated({ ...opcoesTrigger, document: 'matangas/{id}/kamones/{uid}' }, gatilhos.aoCriarKamone);
exports.notificacoesAoAlterarEvento = onDocumentUpdated({ ...opcoesTrigger, timeoutSeconds: 300, document: 'eventos/{id}' }, gatilhos.aoAlterarEvento);
exports.notificacoesAoActualizarInscrito = onDocumentUpdated({ ...opcoesTrigger, document: 'eventos/{id}/inscritos/{uid}' }, gatilhos.aoActualizarInscrito);
exports.notificacoesLembretesEventos = onSchedule({ region: REGIAO, schedule: 'every 15 minutes', timeZone: 'Africa/Luanda', timeoutSeconds: 540 }, gatilhos.enviarLembretesEventos);
// Fase 10: novo benefício desbloqueado (saldo subiu), resgate usado/expirado/cancelado pela equipa, aviso de expiração.
exports.notificacoesAoActualizarSaldo = onDocumentUpdated({ ...opcoesTrigger, document: 'utilizadores/{uid}' }, gatilhos.aoActualizarSaldo);
exports.notificacoesAoActualizarResgate = onDocumentUpdated({ ...opcoesTrigger, document: 'resgates/{id}' }, gatilhos.aoActualizarResgate);
exports.notificacoesAvisosExpiracao = onSchedule({ region: REGIAO, schedule: 'every day 10:00', timeZone: 'Africa/Luanda', timeoutSeconds: 540 }, gatilhos.enviarAvisosExpiracao);
// Dispositivos: um token pertence a um só telemóvel; tokens parados há muito deixam de receber; conta apagada.
exports.notificacoesAoGravarDispositivo = onDocumentWritten({ ...opcoesTrigger, document: 'utilizadores/{uid}/dispositivos/{id}' }, gatilhos.aoGravarDispositivo);
exports.notificacoesLimparTokens = onSchedule({ region: REGIAO, schedule: 'every day 04:15', timeZone: 'Africa/Luanda', timeoutSeconds: 540 }, gatilhos.limparTokensInactivos);
exports.notificacoesAoEliminarUtilizador = onDocumentDeleted({ ...opcoesTrigger, timeoutSeconds: 300, document: 'utilizadores/{uid}' }, gatilhos.aoEliminarUtilizador);

// Back-office: comunicados (sem App Check; papéis ao vivo + auditoria). O envio a todos pode demorar: 9 minutos.
const comunicados = criarHandlersComunicados({
  servico: criarServicoComunicados({ db: bd, notificacoes: servicoNotificacoes }),
  autorizar: async (request, accao) => {
    const ator = await obterPapeis(getAuth(), request);
    exigirPermissao(ator, accao);
    return ator;
  },
  auditar: servicoAdmin.auditar,
});
exports.adminEnviarComunicado = onCall({ ...opcoesAdmin, timeoutSeconds: 540, memory: '512MiB' }, comunicados.adminEnviarComunicado);

// ---------------------------------------------------------------------------
// Fase 9 - chamadas, administração e limpeza da comunidade
// ---------------------------------------------------------------------------
const comunidade = criarHandlersComunidade({
  matangas: matangasSvc,
  eventos: eventosSvc,
  limpeza: limpezaComunidade,
  autorizar: async (request, accao) => {
    const ator = await obterPapeis(getAuth(), request);
    exigirPermissao(ator, accao);
    return ator;
  },
  auditar: servicoAdmin.auditar,
});

// Chamadas do utilizador (App Check como as restantes).
['criarMatanga', 'editarMatanga', 'entrarMatanga', 'entrarMatangaPorCodigo', 'sairMatanga', 'cancelarPedidoMatanga', 'convidarKamone',
  'responderConviteMatanga', 'responderPedidoMatanga', 'removerKamone', 'definirPapelKamone', 'transferirPosseMatanga', 'renovarCodigoMatanga',
  'eliminarMatanga', 'criarEvento', 'editarEvento', 'cancelarEvento', 'inscreverEvento', 'cancelarInscricaoEvento', 'decidirInscricaoEvento',
  'confirmarPresencaEvento', 'marcarPresencaEvento', 'renovarCodigoPresencaEvento'].forEach(nome => {
  // Eliminar a Matanga apaga a capa no Cloudinary.
  exports[nome] = onCall(nome === 'eliminarMatanga' ? comCloudinary(opcoes) : opcoes, comunidade[nome]);
});

// Back-office (sem App Check; papéis ao vivo + auditoria).
exports.adminModerarMatanga = onCall(comCloudinary(opcoesAdmin), comunidade.adminModerarMatanga);
exports.adminCancelarEvento = onCall(opcoesAdmin, comunidade.adminCancelarEvento);

// Triggers: quem sai/é removido perde o acesso (inscrições em eventos só-para-Kamones); conta eliminada.
exports.comunidadeAoRemoverKamone = onDocumentDeleted(comCloudinary({ ...opcoesTrigger, timeoutSeconds: 300, document: 'matangas/{id}/kamones/{uid}' }), comunidade.aoRemoverKamone);
exports.comunidadeAoEliminarUtilizador = onDocumentDeleted(comCloudinary({ ...opcoesTrigger, timeoutSeconds: 540, document: 'utilizadores/{uid}' }), comunidade.aoEliminarUtilizador);

// ---------------------------------------------------------------------------
// Fase 10 - Fezada: resgates (transaccionais), balcão do parceiro, expiração
// ---------------------------------------------------------------------------
const fezada = criarHandlersFezada({
  servico: fezadaSvc,
  operadores: criarServicoOperadores({ db: bd, auth: getAuth() }),
  autorizar: async (request, accao) => {
    const ator = await obterPapeis(getAuth(), request);
    exigirPermissao(ator, accao);
    return ator;
  },
  auditar: servicoAdmin.auditar,
});

// Chamadas do utilizador (App Check como as restantes).
['resgatarRecompensa', 'cancelarResgate'].forEach(nome => {
  exports[nome] = onCall(opcoes, fezada[nome]);
});

// Balcão e back-office (sem App Check; papéis ao vivo; cancelar e operadores são auditados).
['adminConsultarResgate', 'adminValidarResgate', 'adminBalcaoRecentes', 'adminCancelarResgate', 'adminDefinirOperador', 'adminListarOperadores'].forEach(nome => {
  exports[nome] = onCall(opcoesAdmin, fezada[nome]);
});

// Expiração dos resgates por usar (a cada 15 min) e limpeza quando a conta é eliminada.
exports.fezadaExpirarResgates = onSchedule({ region: REGIAO, schedule: 'every 15 minutes', timeZone: 'Africa/Luanda', timeoutSeconds: 540 }, fezada.expirarResgates);
exports.fezadaAoEliminarUtilizador = onDocumentDeleted({ ...opcoesTrigger, timeoutSeconds: 300, document: 'utilizadores/{uid}' }, fezada.aoEliminarUtilizador);

// ---------------------------------------------------------------------------
// Fase 11 - pagamentos Multicaixa (ver pagamentos/): motor reutilizável por subscrição (Fase 12) e eventos pagos (Fase 13)
// ---------------------------------------------------------------------------
// (O serviço `pagamentosSvc` e os segredos criam-se mais acima, antes dos eventos.)
const pagamentos = criarHandlersPagamentos({
  servico: pagamentosSvc,
  autorizar: async (request, accao) => {
    const ator = await obterPapeis(getAuth(), request);
    exigirPermissao(ator, accao);
    return ator;
  },
  auditar: servicoAdmin.auditar,
});

// Chamadas do utilizador (App Check como as restantes). O preço nunca vem da app.
['criarPagamento', 'cancelarPagamento', 'verificarPagamento', 'enviarComprovativoPagamento', 'pedirReembolsoPagamento'].forEach(nome => {
  exports[nome] = onCall({ ...opcoes, secrets: segredosPagamentos }, pagamentos[nome]);
});

// Back-office (sem App Check; papel `pagamentos` ao vivo; tudo auditado).
['adminRevisarComprovativo', 'adminComprovativoUrl', 'adminDecidirReembolso', 'adminMarcarPagamentoRevisto', 'adminReconciliarPagamento'].forEach(nome => {
  exports[nome] = onCall({ ...opcoesAdmin, secrets: segredosPagamentos }, pagamentos[nome]);
});

// Webhook do fornecedor: HTTP público (a segurança é a assinatura HMAC sobre o corpo cru). Sem CORS: não é chamado por browsers.
exports.webhookPagamentos = onRequest({ region: REGIAO, secrets: segredosPagamentos, timeoutSeconds: 60, cors: false }, pagamentos.webhookPagamentos);

// Expirar o que passou do prazo (a cada 5 min) e conferir com o fornecedor os pendentes que o webhook não resolveu (a cada 15 min).
exports.pagamentosExpirar = onSchedule({ region: REGIAO, schedule: 'every 5 minutes', timeZone: 'Africa/Luanda', timeoutSeconds: 540, secrets: segredosPagamentos }, pagamentos.expirarPagamentos);
exports.pagamentosReconciliar = onSchedule({ region: REGIAO, schedule: 'every 15 minutes', timeZone: 'Africa/Luanda', timeoutSeconds: 540, secrets: segredosPagamentos }, pagamentos.reconciliarPagamentos);

// Conta eliminada: os pagamentos guardam-se (contabilidade) mas sem dados pessoais.
exports.pagamentosAoEliminarUtilizador = onDocumentDeleted(comCloudinary({ ...opcoesTrigger, timeoutSeconds: 300, document: 'utilizadores/{uid}' }), pagamentos.aoEliminarUtilizador);

// Notificações dos pagamentos (Fase 11).
exports.notificacoesAoActualizarPagamento = onDocumentUpdated({ ...opcoesTrigger, document: 'pagamentos/{id}' }, gatilhos.aoActualizarPagamento);

// ---------------------------------------------------------------------------
// Fase 12 - subscrição: estado (ACTIVA → EXPIRADA) por Function agendada, lembrete de renovação, cancelamento pela equipa
// ---------------------------------------------------------------------------
// A consulta de grupo `subscricao` (estado + fim) usa o índice de firestore.indexes.json. O motor de pagamentos (acima) continua a ser
// quem ACTIVA/PROLONGA a subscrição ao confirmar um pagamento e a desfaz nos reembolsos.
const subscricoes = criarHandlersSubscricoes({
  servico: subscricoesSvc,
  autorizar: async (request, accao) => {
    const ator = await obterPapeis(getAuth(), request);
    exigirPermissao(ator, accao);
    return ator;
  },
  auditar: servicoAdmin.auditar,
});

// Marca como EXPIRADA o que passou do fim (a cada 15 min). A app já trata como expirada pela data; isto grava o estado e dispara o aviso.
exports.subscricoesExpirar = onSchedule({ region: REGIAO, schedule: 'every 15 minutes', timeZone: 'Africa/Luanda', timeoutSeconds: 540 }, subscricoes.expirarSubscricoes);

// Back-office (sem App Check; papel `subscricoes` ao vivo; auditado). Não devolve dinheiro: reembolsos são em Pagamentos.
exports.adminCancelarSubscricao = onCall(opcoesAdmin, subscricoes.adminCancelarSubscricao);

// Avisos ao utilizador (Fase 8): «a acabar» (diário, 10:30 de Luanda) e «expirada»/«cancelada» quando o estado muda.
exports.notificacoesAvisosRenovacao = onSchedule({ region: REGIAO, schedule: 'every day 10:30', timeZone: 'Africa/Luanda', timeoutSeconds: 540 }, gatilhos.enviarAvisosRenovacao);
exports.notificacoesAoActualizarSubscricao = onDocumentUpdated({ ...opcoesTrigger, document: 'utilizadores/{uid}/subscricao/{id}' }, gatilhos.aoActualizarSubscricao);

// Conta eliminada: a subscrição não sobrevive à conta (os pagamentos guardam-se anonimizados: Fase 11).
exports.subscricoesAoEliminarUtilizador = onDocumentDeleted({ ...opcoesTrigger, document: 'utilizadores/{uid}' }, subscricoes.aoEliminarUtilizador);

// ---------------------------------------------------------------------------
// Fase 13 - eventos pagos (ver eventospagos/): inscrição por pagamento, vaga reservada até ao webhook, reembolso se o evento for
// cancelado e repasse ao organizador. A inscrição usa as chamadas do motor de pagamentos (criarPagamento com origem EVENTO).
// ---------------------------------------------------------------------------
const eventosPagosSvc = criarServicoEventosPagos({ db: bd, pagamentos: pagamentosSvc });
const eventosPagos = criarHandlersEventosPagos({
  servico: eventosPagosSvc,
  autorizar: async (request, accao) => {
    const ator = await obterPapeis(getAuth(), request);
    exigirPermissao(ator, accao);
    return ator;
  },
  auditar: servicoAdmin.auditar,
});

// Back-office (sem App Check; só administradores, ao vivo; tudo auditado). Os reembolsos em lote usam o motor de pagamentos (segredos).
['adminDefinirOrganizador', 'adminDefinirConfigEventosPagos', 'adminLiquidarRepasse', 'adminRecalcularRepasse'].forEach(nome => {
  exports[nome] = onCall(opcoesAdmin, eventosPagos[nome]);
});
['adminConcluirReembolsosEvento', 'adminReprocessarCancelamentoEvento'].forEach(nome => {
  exports[nome] = onCall({ ...opcoesAdmin, timeoutSeconds: 540, secrets: segredosPagamentos }, eventosPagos[nome]);
});

// Evento pago cancelado: cancela as referências por pagar e pede o reembolso de tudo o que foi pago. A varredura (a cada 30 min) repete
// o que tiver falhado, e o repasse ao organizador gera-se uma vez por dia (fim do evento + 3 dias, sem reembolsos por decidir).
exports.eventosPagosAoAlterarEvento = onDocumentUpdated({ ...opcoesTrigger, timeoutSeconds: 540, secrets: segredosPagamentos, document: 'eventos/{id}' }, eventosPagos.aoAlterarEvento);
exports.eventosPagosVarrerCancelamentos = onSchedule({ region: REGIAO, schedule: 'every 30 minutes', timeZone: 'Africa/Luanda', timeoutSeconds: 540, secrets: segredosPagamentos }, eventosPagos.varrerCancelamentos);
exports.eventosPagosGerarRepasses = onSchedule({ region: REGIAO, schedule: 'every day 05:00', timeZone: 'Africa/Luanda', timeoutSeconds: 540 }, eventosPagos.gerarRepasses);

// Aviso ao organizador quando o repasse é liquidado.
exports.notificacoesAoActualizarRepasse = onDocumentUpdated({ ...opcoesTrigger, document: 'repasses/{id}' }, gatilhos.aoActualizarRepasse);

// ---------------------------------------------------------------------------
// Fase 14 - pesquisa global e convites (ver pesquisa/, convites/ e partilha/)
// ---------------------------------------------------------------------------
// PESQUISA (D3): índice próprio em `indicePesquisa` mantido por gatilhos (só o servidor o lê/escreve). A chamada `pesquisar` aplica
// bloqueios e privacidade de quem pergunta. O índice usa um índice composto novo (firestore.indexes.json): publicar os índices.
const pesquisaSvc = criarServicoPesquisa({ db: bd, haBloqueio: amizadesSvc.haBloqueio, relacaoCom: amizadesSvc.relacaoCom });
const pesquisa = criarHandlersPesquisa({
  servico: pesquisaSvc,
  autorizar: async (request, accao) => {
    const ator = await obterPapeis(getAuth(), request);
    exigirPermissao(ator, accao);
    return ator;
  },
  auditar: servicoAdmin.auditar,
});
exports.pesquisar = onCall({ ...opcoes, timeoutSeconds: 30 }, pesquisa.pesquisar);
['adminEstadoPesquisa', 'adminInspeccionarPesquisa'].forEach(nome => {
  exports[nome] = onCall(opcoesAdmin, pesquisa[nome]);
});
exports.adminReconstruirPesquisa = onCall({ ...opcoesAdmin, timeoutSeconds: 300 }, pesquisa.adminReconstruirPesquisa);

// Um gatilho por colecção de origem: volta a ler o documento e põe a entrada do índice igual (idempotente; só escreve se algo pesquisável mudou).
[
  ['pesquisaPessoa', 'perfisPublicos/{id}', 'PESSOA'],
  ['pesquisaPublicacao', 'publicacoes/{id}', 'PUBLICACAO'],
  ['pesquisaDesafio', 'desafios/{id}', 'DESAFIO'],
  ['pesquisaMatanga', 'matangas/{id}', 'MATANGA'],
  ['pesquisaEvento', 'eventos/{id}', 'EVENTO'],
  ['pesquisaParceiro', 'parceiros/{id}', 'PARCEIRO'],
  ['pesquisaRecompensa', 'recompensas/{id}', 'RECOMPENSA'],
].forEach(([nome, documento, tipo]) => {
  exports[nome] = onDocumentWritten({ ...opcoesTrigger, document: documento }, pesquisa.sincronizarDe(tipo));
});
// Desafios e eventos que terminam não geram nenhum evento: saem do índice aqui (a consulta já os ignora; isto só poupa espaço).
exports.pesquisaLimparExpirados = onSchedule({ region: REGIAO, schedule: 'every day 04:30', timeZone: 'Africa/Luanda', timeoutSeconds: 300 }, async () => {
  let r;
  do { r = await pesquisaSvc.limparExpirados(); } while (r.haMais);
});

// CONVITES: código por utilizador, atribuição no registo, recompensa na 1.ª actividade válida do convidado (com anti-abuso).
// O domínio dos links é por ambiente (functions/.env.<ambiente>: DOMINIO_PARTILHA) e tem de coincidir com src/config/ambientes.js.
const DOMINIO_PARTILHA = process.env.DOMINIO_PARTILHA || 'deeko.com';
const convitesSvc = criarServicoConvites({ db: bd, servicoPontos, haBloqueio: amizadesSvc.haBloqueio, dominio: DOMINIO_PARTILHA });
const convites = criarHandlersConvites({
  servico: convitesSvc,
  autorizar: async (request, accao) => {
    const ator = await obterPapeis(getAuth(), request);
    exigirPermissao(ator, accao);
    return ator;
  },
  auditar: servicoAdmin.auditar,
});
exports.obterConvite = onCall(opcoes, convites.obterConvite);
exports.aplicarCodigoConvite = onCall(opcoes, convites.aplicarCodigoConvite);
['adminListarConvites', 'adminResumoConvites', 'adminDecidirIndicacao', 'adminDefinirConfigConvites'].forEach(nome => {
  exports[nome] = onCall(opcoesAdmin, convites[nome]);
});
// Primeira actividade VÁLIDA do convidado (validada pelo servidor ou aprovada pela equipa) -> paga os dois, uma vez.
exports.convitesAoActualizarActividade = onDocumentUpdated({ ...opcoesTrigger, document: 'actividades/{id}' }, convites.aoActualizarActividade);
exports.convitesVarrer = onSchedule({ region: REGIAO, schedule: 'every 6 hours', timeZone: 'Africa/Luanda', timeoutSeconds: 540 }, convites.varrer);
exports.convitesAoEliminarUtilizador = onDocumentDeleted({ ...opcoesTrigger, document: 'utilizadores/{uid}' }, convites.aoEliminarUtilizador);
// Aviso aos dois quando a recompensa é paga.
exports.notificacoesAoActualizarIndicacao = onDocumentUpdated({ ...opcoesTrigger, document: 'indicacoes/{id}' }, gatilhos.aoActualizarIndicacao);

// PARTILHA (Open Graph): `/convite/**` e `/p/**` do domínio da app (Firebase Hosting, ver firebase.json) chegam aqui. Pública, sem App Check.
const partilha = criarHandlersPartilha({
  servico: criarServicoPartilha({
    db: bd,
    convites: convitesSvc,
    dominio: DOMINIO_PARTILHA,
    lojas: { play: process.env.LINK_PLAY_STORE || 'https://play.google.com/store/apps/details?id=com.deeko', apple: process.env.LINK_APP_STORE || null },
  }),
});
exports.paginaPartilha = onRequest({ region: REGIAO, cors: false, invoker: 'public', timeoutSeconds: 30, memory: '256MiB' }, partilha.paginaPartilha);
