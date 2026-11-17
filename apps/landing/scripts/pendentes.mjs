/**
 * O que tem de estar preenchido para publicar em PRODUÇÃO. Devolve a lista do que falta.
 * Em dev/staging não bloqueia (as páginas mostram avisos de «rascunho»).
 */
export const OBRIGATORIAS_PROD = [
  ['NEXT_PUBLIC_SITE_URL', 'endereço público do site'],
  ['NEXT_PUBLIC_EMAIL_APOIO', 'email de apoio'],
  ['NEXT_PUBLIC_EMAIL_PRIVACIDADE', 'email para pedidos de privacidade'],
  ['NEXT_PUBLIC_EMPRESA_NOME', 'nome legal do titular'],
  ['NEXT_PUBLIC_EMPRESA_NIF', 'NIF do titular'],
  ['NEXT_PUBLIC_EMPRESA_MORADA', 'morada do titular'],
];

export function pendentesProd(env) {
  const falta = OBRIGATORIAS_PROD.filter(([k]) => !String(env[k] ?? '').trim()).map(([k, d]) => `${k} (${d})`);
  if (env.NEXT_PUBLIC_TEXTOS_LEGAIS_REVISTOS !== 'true') {
    falta.push('NEXT_PUBLIC_TEXTOS_LEGAIS_REVISTOS=true (Privacidade, Termos e Reembolso revistos pelo jurídico)');
  }
  return falta;
}
