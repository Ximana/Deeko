/** Ambiente do site. FIXADO NO BUILD (scripts/com-ambiente.mjs). Só `prod` é indexável. */
const VALIDOS = ['dev', 'staging', 'prod'];
export const AMBIENTE = VALIDOS.includes(process.env.NEXT_PUBLIC_DEEKO_AMBIENTE) ? process.env.NEXT_PUBLIC_DEEKO_AMBIENTE : 'dev';
export const EM_PRODUCAO = AMBIENTE === 'prod';
