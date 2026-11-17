/**
 * Escala de espaçamento, raios e sombras.
 * Design 100% flat: sem bordas decorativas e sem sombras - a separação
 * visual entre elementos vem só de `cores.surface`/`cores.surfaceAlt`.
 */
// Regra das margens laterais:
//  - Ecrãs da app (principais e de detalhe): `espacamento.lg` (16).
//  - Ecrãs de autenticação/onboarding (formulários centrados): `espacamento.xl` (24).
//  - Folhas e painéis flutuantes têm o seu próprio padding interno.
export const espacamento = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
  xxxl: 48,
};

export const raio = {
  sm: 8,
  md: 14,
  lg: 20,
  xl: 28,
  full: 999,
};

// Sombra discreta, mantida apenas para um caso futuro genuinamente
// justificado (ex.: um modal/dropdown a flutuar sobre conteúdo não
// relacionado). Não é usada em mais lado nenhum da app: cartões, tab
// bar e outros painéis foram todos passados a um design 100% flat -
// sem sombra, sem borda - distinguidos apenas por `cores.surface`.
export const sombra = {
  soft: {
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 10,
    elevation: 2,
  },
};

export default { espacamento, raio, sombra };
