import { PhoneAuthProvider, signInWithCredential, signOut, verifyPhoneNumber } from '@react-native-firebase/auth';
import { httpsCallable } from '@react-native-firebase/functions';
import { autenticacao, funcoes } from './inicializacao';
import { perfilExiste } from './perfil';
import { criarErro } from './erros';

/**
 * Verificação do contacto no registo (código de 6 dígitos).
 *
 *  - SMS:   Firebase Phone Auth. Confirmar o código AUTENTICA um utilizador
 *           "só com telefone"; no fim do registo juntamos-lhe o email/palavra
 *           passe (ver `criarContaEmail`). Assim o servidor sabe, com certeza,
 *           que o número foi verificado (claim `phone_number` do token).
 *  - EMAIL: o Firebase não envia códigos por email, por isso usamos Cloud
 *           Functions (functions/index.js).
 */

// ---------------------------------------------------------------------------
// SMS
// ---------------------------------------------------------------------------

// Estado da verificação em curso (só existe uma de cada vez).
let sessaoSms = null; // { numero, verificationId, credencial }

/**
 * Pede o envio do SMS. Resolve com `{ automatico }`:
 *  - automatico = false: SMS enviado, o utilizador escreve o código.
 *  - automatico = true:  o Android verificou sem código (verificação instantânea
 *    ou leitura automática do SMS) - chamar `confirmarCodigoSms(numero, null)`.
 * `aoVerificarAutomaticamente` é chamado se a leitura automática só acontecer
 * DEPOIS de o SMS ter sido enviado.
 *
 * Atenção: no Android a verificação instantânea pode nunca emitir o estado
 * "sent" - por isso tratamos `verified` como resposta válida.
 */
export function enviarCodigoSms(numero, { reenviar = false, aoVerificarAutomaticamente } = {}) {
  return new Promise((resolver, rejeitar) => {
    let respondido = false;
    const responder = valor => {
      if (!respondido) {
        respondido = true;
        resolver(valor);
      }
    };

    const ouvinte = verifyPhoneNumber(autenticacao(), numero, 60, reenviar);
    ouvinte.on(
      'state_changed',
      snapshot => {
        if (snapshot.state === 'sent') {
          sessaoSms = { numero, verificationId: snapshot.verificationId, credencial: null };
          responder({ automatico: false });
        } else if (snapshot.state === 'verified') {
          sessaoSms = {
            numero,
            verificationId: snapshot.verificationId,
            credencial: PhoneAuthProvider.credential(snapshot.verificationId, snapshot.code),
          };
          if (respondido) aoVerificarAutomaticamente?.();
          else responder({ automatico: true });
        }
      },
      erro => {
        if (!respondido) {
          respondido = true;
          rejeitar(erro);
        }
      },
    );
  });
}

/**
 * Confirma o código (ou, se `codigo` for null, usa a verificação automática).
 * Autentica o utilizador de telefone. Se esse número já pertencer a uma conta
 * registada, recusa e termina a sessão - registar não pode entrar na conta de
 * outra pessoa.
 */
export async function confirmarCodigoSms(numero, codigo) {
  if (!sessaoSms || sessaoSms.numero !== numero) throw criarErro('auth/session-expired');

  const credencial = sessaoSms.credencial ?? PhoneAuthProvider.credential(sessaoSms.verificationId, codigo);
  const { user } = await signInWithCredential(autenticacao(), credencial);
  sessaoSms = null;

  if (await perfilExiste(user.uid)) {
    await signOut(autenticacao());
    throw criarErro('app/contacto-ja-registado');
  }
  return user;
}

// ---------------------------------------------------------------------------
// EMAIL (Cloud Functions)
// ---------------------------------------------------------------------------

export async function enviarCodigoEmail(email) {
  await httpsCallable(funcoes(), 'enviarCodigoEmail')({ email });
}

export async function confirmarCodigoEmail(email, codigo) {
  await httpsCallable(funcoes(), 'confirmarCodigoEmail')({ email, codigo });
}

/** Com a conta já criada, pede ao servidor para marcar o email como verificado. */
export async function marcarEmailVerificado() {
  await httpsCallable(funcoes(), 'marcarEmailVerificado')();
}

// ---------------------------------------------------------------------------
// Fachada usada pelo contexto de autenticação
// ---------------------------------------------------------------------------

export async function enviarCodigo({ canal, destino, reenviar, aoVerificarAutomaticamente }) {
  if (canal === 'SMS') return enviarCodigoSms(destino, { reenviar, aoVerificarAutomaticamente });
  await enviarCodigoEmail(destino);
  return { automatico: false };
}

export async function confirmarCodigo({ canal, destino, codigo }) {
  if (canal === 'SMS') {
    await confirmarCodigoSms(destino, codigo);
  } else {
    await confirmarCodigoEmail(destino, codigo);
  }
}
