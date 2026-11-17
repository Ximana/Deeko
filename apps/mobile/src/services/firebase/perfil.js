import {
  doc,
  getDocFromServer,
  onSnapshot,
  serverTimestamp,
  writeBatch,
} from '@react-native-firebase/firestore';
import { bd } from './inicializacao';
import { criarErro, codigoDoErro } from './erros';
import { comLimite } from './limite';

/**
 * Perfil do utilizador no Firestore.
 *
 * Modelo de dados (regras em firestore.rules):
 *
 *   utilizadores/{uid}     PRIVADO - só o próprio lê/escreve (NIF, contacto, email...).
 *   perfisPublicos/{uid}   o que os outros utilizadores podem ver (nome, avatar).
 *   nifs/{nif}             reserva de NIF -> garante 1 conta por NIF (id do documento
 *                          = NIF, por isso uma segunda criação é recusada pelas regras).
 *
 * Os campos de gamificação (saldoPontos, totalActividades, distanciaTotalKm,
 * diasConsistentesSeguidos...) começam a 0 e as regras NÃO deixam o cliente alterá-los: desde a
 * Fase 4 só as Cloud Functions os escrevem (functions/pontuacao/), e o livro de pontos está em
 * utilizadores/{uid}/transaccoes (ver services/firebase/pontos.js).
 */

export const COLECOES = {
  UTILIZADORES: 'utilizadores',
  PUBLICOS: 'perfisPublicos',
  NIFS: 'nifs',
};

// Campos que o próprio utilizador pode alterar depois de registado (têm de
// coincidir com `firestore.rules`). Tudo o resto no objecto `utilizador`
// (pontos, quilómetros, contadores...) é do servidor: o telemóvel só lê.
export const CAMPOS_EDITAVEIS = [
  'nome',
  'avatarUrl',
  'pesoKg',
  'genero',
  'pais',
  'cidade',
  'actividadePrincipal',
  'actividadesPrincipais',
  'objectivo',
  'preferencias',
];

/**
 * Preferências do utilizador (mapa `preferencias` em utilizadores/{uid}) e valores por omissão.
 * Contas anteriores à Fase 2 não têm o mapa: lê-se SEMPRE através de `preferenciasDe` (e as
 * Cloud Functions da Fase 8 têm de tratar "em falta" como o valor por omissão).
 * Chaves e tipos são validados em firestore.rules (`preferenciasValidas`) - mantém os dois em sincronia.
 */
export const PREFERENCIAS_OMISSAO = {
  notificarBeneficios: true, // Fezada: "novos benefícios dos parceiros"
  notificacoesPush: true, // interruptor geral do PUSH (a lista na app mantém-se)
  notificacoesAmigos: true, // pedidos de amizade, pedidos aceites e actividade de amigos
  notificacoesInteraccoes: true, // kules e dicas nas tuas publicações
  notificacoesDesafios: true, // desafios concluídos e conquistas
  notificacoesComunidade: true, // convites e pedidos das Matanga, lembretes e avisos de eventos (Fase 9)
  usarQuilometros: true, // false = milhas
  perfilPublico: true, // false = perfil privado: só amigos veem as publicações; fora do ranking (Fase 7)
  partilharActividades: true, // false = ao terminar, a actividade NÃO vem marcada para publicar no feed (decides caso a caso)
  partilharLocalizacao: true, // false = as tuas publicações não mostram o mapa/percurso a ninguém (o servidor impõe)
  consentimentoMarketing: false, // aceitas receber comunicações promocionais (sem consentimento, nunca)
};

/** Preferências efectivas do utilizador: o que guardou por cima dos valores por omissão. */
export function preferenciasDe(perfil) {
  const guardadas = perfil?.preferencias && typeof perfil.preferencias === 'object' ? perfil.preferencias : {};
  const resultado = { ...PREFERENCIAS_OMISSAO };
  Object.keys(PREFERENCIAS_OMISSAO).forEach(chave => {
    if (typeof guardadas[chave] === 'boolean') resultado[chave] = guardadas[chave];
  });
  return resultado;
}

const paraISO = timestamp => (timestamp && typeof timestamp.toDate === 'function' ? timestamp.toDate().toISOString() : null);

/**
 * Converte o documento no objecto `utilizador` usado pela app. O resto da app
 * espera `utilizador.id` (não `uid`) e datas simples (não Timestamps).
 */
export function converterPerfil(snapshot) {
  const dados = snapshot.data() ?? {};
  return {
    ...dados,
    id: snapshot.id,
    criadoEm: paraISO(dados.criadoEm),
    actualizadoEm: paraISO(dados.actualizadoEm),
  };
}

/**
 * Escuta o perfil em tempo real. `aoReceber({ existe, daCache, perfil })`.
 *
 * `daCache` importa: sem rede, um documento que não está em cache aparece como
 * "não existe" (daCache = true) - isso NÃO quer dizer que o perfil não exista no
 * servidor, por isso quem chama não deve tomar essa resposta como definitiva.
 */
export function observarPerfil(uid, aoReceber, aoErro) {
  return onSnapshot(
    doc(bd(), COLECOES.UTILIZADORES, uid),
    snapshot => {
      const existe = snapshot.exists();
      aoReceber({
        existe,
        daCache: snapshot.metadata.fromCache,
        perfil: existe ? converterPerfil(snapshot) : null,
      });
    },
    aoErro,
  );
}

/** Pergunta ao servidor (não à cache) se o perfil existe. */
export async function perfilExiste(uid) {
  const snapshot = await getDocFromServer(doc(bd(), COLECOES.UTILIZADORES, uid));
  return snapshot.exists();
}

/**
 * Cria, numa única escrita atómica, o perfil privado, o perfil público e a
 * reserva do NIF. Se o NIF já estiver reservado por outra conta, as regras
 * recusam o lote inteiro (permission-denied) e nada é criado.
 */
export async function criarPerfil({
  uid,
  email,
  avatarUrl = null,
  dados,
  metodo,
  emailVerificado,
  contactoVerificado,
}) {
  const firestore = bd();
  const agora = serverTimestamp();

  const perfil = {
    uid,
    nome: dados.nome,
    email,
    nif: dados.nif,
    contacto: dados.contacto,
    genero: dados.genero,
    pais: dados.pais,
    cidade: dados.cidade,
    actividadePrincipal: dados.actividadePrincipal ?? null,
    actividadesPrincipais: dados.actividadesPrincipais ?? [],
    objectivo: dados.objectivo ?? null,
    avatarUrl,
    pesoKg: null,
    preferencias: { ...PREFERENCIAS_OMISSAO },
    metodoRegisto: metodo,
    emailVerificado,
    contactoVerificado,
    totalActividades: 0,
    diasConsistentesSeguidos: 0,
    desafiosConcluidos: 0,
    saldoPontos: 0,
    distanciaTotalKm: 0, // quilómetros válidos: é o que decide o nível (só o servidor os altera)
    criadoEm: agora,
    actualizadoEm: agora,
  };

  const lote = writeBatch(firestore);
  lote.set(doc(firestore, COLECOES.UTILIZADORES, uid), perfil);
  lote.set(doc(firestore, COLECOES.PUBLICOS, uid), { uid, nome: dados.nome, avatarUrl, criadoEm: agora });
  lote.set(doc(firestore, COLECOES.NIFS, dados.nif), { uid, criadoEm: agora });

  try {
    await comLimite(lote.commit());
  } catch (erro) {
    // O motivo mais provável de uma recusa das regras é o NIF já estar reservado
    // (as regras não deixam ler a reserva de outros, por isso não dá para
    // distinguir com certeza). Se vires isto sem razão, confirma que as regras
    // foram publicadas: `npm run firebase:regras`.
    if (codigoDoErro(erro) === 'firestore/permission-denied') {
      if (__DEV__) console.warn('[firebase] criarPerfil recusado pelas regras:', erro?.message);
      throw criarErro('app/nif-ja-registado');
    }
    throw erro;
  }
}

/** Guarda alterações ao perfil (só os campos de `CAMPOS_EDITAVEIS`). */
export async function actualizarPerfil(uid, alteracoes) {
  const proibidos = Object.keys(alteracoes).filter(campo => !CAMPOS_EDITAVEIS.includes(campo));
  if (proibidos.length > 0) throw criarErro('app/campo-nao-editavel', `Campo não editável: ${proibidos.join(', ')}`);

  const firestore = bd();
  const agora = serverTimestamp();
  const lote = writeBatch(firestore);

  lote.update(doc(firestore, COLECOES.UTILIZADORES, uid), { ...alteracoes, actualizadoEm: agora });

  const publico = {};
  if ('nome' in alteracoes) publico.nome = alteracoes.nome;
  if ('avatarUrl' in alteracoes) publico.avatarUrl = alteracoes.avatarUrl;
  if (Object.keys(publico).length > 0) {
    lote.update(doc(firestore, COLECOES.PUBLICOS, uid), publico);
  }

  await comLimite(lote.commit());
}

/**
 * Escuta o perfil PÚBLICO de qualquer utilizador (nome e foto, o que os outros vêem).
 * `aoReceber({ existe, perfil })` com `perfil = { id, nome, avatarUrl }`.
 */
export function observarPerfilPublico(uid, aoReceber, aoErro) {
  return onSnapshot(
    doc(bd(), COLECOES.PUBLICOS, uid),
    snapshot => {
      const existe = snapshot.exists();
      const dados = existe ? snapshot.data() : null;
      aoReceber({
        existe,
        perfil: existe ? { id: snapshot.id, nome: dados.nome ?? '', avatarUrl: dados.avatarUrl ?? null } : null,
      });
    },
    aoErro,
  );
}

/** Apaga os três documentos do utilizador (usado ao eliminar a conta). */
export async function eliminarPerfil(uid, nif) {
  const firestore = bd();
  const lote = writeBatch(firestore);
  lote.delete(doc(firestore, COLECOES.UTILIZADORES, uid));
  lote.delete(doc(firestore, COLECOES.PUBLICOS, uid));
  if (nif) lote.delete(doc(firestore, COLECOES.NIFS, nif));
  await comLimite(lote.commit());
}
