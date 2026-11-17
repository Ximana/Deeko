import { AMBIENTE, EM_PRODUCAO } from './ambientes';

const limpo = v => (typeof v === 'string' && v.trim() ? v.trim() : null);
const URL_OMISSAO = { prod: 'https://deeko.com', staging: 'https://staging.deeko.com', dev: 'http://localhost:3200' };

/** Endereço público sem barra final. */
export const URL_SITE = (limpo(process.env.NEXT_PUBLIC_SITE_URL) ?? URL_OMISSAO[AMBIENTE]).replace(/\/+$/, '');

export const SITE = {
  nome: 'Deeko',
  slogan: 'Corre, caminha e pedala. Ganha pontos.',
  descricao: 'Corre, caminha e pedala: ganha pontos por cada quilómetro, supera desafios e troca os pontos por recompensas de parceiros.',
  url: URL_SITE,
  idioma: 'pt-PT',
  pais: 'Angola',
  pacoteAndroid: 'com.deeko',
  lojas: {
    playStore: limpo(process.env.NEXT_PUBLIC_LINK_PLAY_STORE),
    appStore: limpo(process.env.NEXT_PUBLIC_LINK_APP_STORE),
  },
  contactos: {
    apoio: limpo(process.env.NEXT_PUBLIC_EMAIL_APOIO),
    privacidade: limpo(process.env.NEXT_PUBLIC_EMAIL_PRIVACIDADE),
    parceiros: limpo(process.env.NEXT_PUBLIC_EMAIL_PARCEIROS) ?? limpo(process.env.NEXT_PUBLIC_EMAIL_APOIO),
    whatsapp: (limpo(process.env.NEXT_PUBLIC_WHATSAPP) ?? '').replace(/\D/g, '') || null,
  },
  titular: {
    nome: limpo(process.env.NEXT_PUBLIC_EMPRESA_NOME),
    nif: limpo(process.env.NEXT_PUBLIC_EMPRESA_NIF),
    morada: limpo(process.env.NEXT_PUBLIC_EMPRESA_MORADA),
  },
  /** Os textos legais são um rascunho técnico até o jurídico os rever (roadmap D11). */
  textosLegaisRevistos: process.env.NEXT_PUBLIC_TEXTOS_LEGAIS_REVISTOS === 'true',
};

export const INDEXAVEL = EM_PRODUCAO;
export const DATA_TEXTOS_LEGAIS = '2026-11-15';

export const urlAbsoluto = (caminho = '/') => `${URL_SITE}${caminho.startsWith('/') ? caminho : `/${caminho}`}`;

export function ligacaoEmail(para, assunto) {
  if (!para) return null;
  return `mailto:${para}${assunto ? `?subject=${encodeURIComponent(assunto)}` : ''}`;
}
export function ligacaoWhatsapp(numero, texto) {
  if (!numero) return null;
  return `https://wa.me/${numero}${texto ? `?text=${encodeURIComponent(texto)}` : ''}`;
}
