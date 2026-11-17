import { httpsCallable } from '@react-native-firebase/functions';
import { funcoes } from './inicializacao';
import { codigoDoErro, criarErro } from './erros';

/** Códigos em que o servidor explica o motivo em português: a mensagem mostra-se tal e qual. */
const CODIGOS_DO_SERVIDOR = [
  'functions/failed-precondition', 'functions/not-found', 'functions/permission-denied', 'functions/invalid-argument',
  'functions/resource-exhausted', 'functions/already-exists',
];

/** Chama uma Cloud Function e devolve `data`. Erros do servidor viram `app/servidor` com a mensagem original. */
export async function chamarServidor(nome, dados) {
  try {
    const r = await httpsCallable(funcoes(), nome)(dados);
    return r.data;
  } catch (erro) {
    if (CODIGOS_DO_SERVIDOR.includes(codigoDoErro(erro)) && erro.message) {
      const novo = criarErro('app/servidor', erro.message);
      novo.detalhes = erro.details ?? null;
      novo.originalCode = codigoDoErro(erro);
      throw novo;
    }
    throw erro;
  }
}
