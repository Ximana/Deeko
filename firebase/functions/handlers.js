'use strict';
const { HttpsError } = require('firebase-functions/v2/https');
const codigo = require('./codigo');

/**
 * Lógica das 3 Functions de verificação de email, SEM dependências do Firebase
 * (tudo é injectado). Assim testa-se de forma rápida e determinística, sem
 * emuladores - ver test/handlers.test.js.
 *
 * Dependências:
 *   db            Firestore (ou fake) - usa collection().doc(), runTransaction()
 *   auth          Admin Auth (ou fake) - usa updateUser()
 *   enviarEmail   async ({ para, codigo }) => void
 *   agora         () => ms (relógio, para os testes)
 */
function criarHandlers({ db, auth, enviarEmail, agora = Date.now }) {
  const verificacoes = () => db.collection('verificacoesEmail');

  async function enviarCodigoEmail(request) {
    const email = codigo.normalizarEmail(request.data?.email);
    if (!codigo.emailValido(email)) throw new HttpsError('invalid-argument', 'Email inválido.');

    const ref = verificacoes().doc(codigo.idDoEmail(email));
    const instante = agora();
    const codigoNovo = codigo.gerarCodigo();
    const sal = codigo.gerarSal();

    // Transacção: limites de envio + gravação do novo código sem corridas.
    // O erro é lançado DEPOIS (lançá-lo dentro faria rollback ao registo dos envios).
    const decisao = await db.runTransaction(async t => {
      const snap = await t.get(ref);
      const avaliacao = codigo.avaliarEnvio(snap.exists ? snap.data() : null, instante);
      if (avaliacao.permitido) {
        t.set(ref, {
          hash: codigo.hashDoCodigo(codigoNovo, sal),
          sal,
          expiraEm: instante + codigo.VALIDADE_CODIGO_MS,
          tentativas: 0,
          verificado: false,
          envios: avaliacao.envios,
        });
      }
      return avaliacao;
    });

    if (!decisao.permitido) {
      throw new HttpsError('resource-exhausted', 'Aguarda um pouco antes de pedir outro código.');
    }

    try {
      await enviarEmail({ para: email, codigo: codigoNovo });
    } catch (erro) {
      console.error('Falha a enviar email de verificação', erro);
      throw new HttpsError('unavailable', 'Não foi possível enviar o email.');
    }
    return { ok: true };
  }

  async function confirmarCodigoEmail(request) {
    const email = codigo.normalizarEmail(request.data?.email);
    if (!codigo.emailValido(email)) throw new HttpsError('invalid-argument', 'Email inválido.');

    const ref = verificacoes().doc(codigo.idDoEmail(email));
    const instante = agora();

    // O erro só pode ser lançado DEPOIS da transacção: lançá-lo lá dentro faria
    // rollback e o contador de tentativas falhadas nunca ficaria gravado.
    const resultado = await db.runTransaction(async t => {
      const snap = await t.get(ref);
      const estado = snap.exists ? snap.data() : null;
      const avaliacao = codigo.avaliarTentativa(estado, request.data?.codigo, instante);

      if (avaliacao.ok) {
        // Confirmado: fica válido 30 min para o registo ser concluído; o hash deixa de servir.
        t.update(ref, { verificado: true, hash: null, expiraEm: instante + codigo.VALIDADE_VERIFICACAO_MS });
      } else if (avaliacao.motivo === 'incorrecto') {
        t.update(ref, { tentativas: avaliacao.tentativas });
      }
      return avaliacao;
    });

    if (!resultado.ok) throw new HttpsError('failed-precondition', 'Código inválido ou expirado.');
    return { ok: true };
  }

  /** Chamada já autenticado (conta acabada de criar): marca o email dessa conta como verificado. */
  async function marcarEmailVerificado(request) {
    if (!request.auth) throw new HttpsError('unauthenticated', 'Sem sessão.');
    const email = codigo.normalizarEmail(request.auth.token?.email);
    if (!email) throw new HttpsError('failed-precondition', 'A conta não tem email.');

    const ref = verificacoes().doc(codigo.idDoEmail(email));
    const snap = await ref.get();
    const estado = snap.exists ? snap.data() : null;
    if (!estado || estado.verificado !== true || agora() > estado.expiraEm) {
      throw new HttpsError('failed-precondition', 'Código inválido ou expirado.');
    }

    await auth.updateUser(request.auth.uid, { emailVerified: true });
    await ref.delete();
    return { ok: true };
  }

  return { enviarCodigoEmail, confirmarCodigoEmail, marcarEmailVerificado };
}

module.exports = { criarHandlers };
