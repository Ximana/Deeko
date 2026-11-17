import { criarErro } from './erros';

// Sem ligação, o Firestore guarda a escrita e só "responde" quando voltar a
// haver rede - sem isto o botão ficava a rodar para sempre.
export const LIMITE_ESCRITA_MS = 20000;

/**
 * Rejeita com `firestore/unavailable` se `promessa` não terminar a tempo.
 * `aoExpirar` (opcional) corre nesse caso - ex.: cancelar um envio de ficheiro.
 */
export function comLimite(promessa, ms = LIMITE_ESCRITA_MS, aoExpirar) {
  let temporizador;
  const limite = new Promise((_, rejeitar) => {
    temporizador = setTimeout(() => {
      try {
        aoExpirar?.();
      } catch {
        // cancelar é "o melhor possível"
      }
      rejeitar(criarErro('firestore/unavailable'));
    }, ms);
  });
  return Promise.race([promessa, limite]).finally(() => clearTimeout(temporizador));
}
