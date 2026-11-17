/**
 * =============================================================
 *  ARQUIVO DE CORES - ÚNICA FONTE DA IDENTIDADE VISUAL DA APP
 * =============================================================
 * Identidade Deeko: VERDE-LIMA (#7CFF07) + preto (#191919) + branco.
 * Tudo o resto (cinzentos, feedback) é neutro/UI e serve só de apoio
 * à leitura - não faz parte da identidade visual.
 *
 * MONOREPO: as cores da MARCA (o verde, o preto e a escala verde*) vêm de
 * `packages/marca/marca.json` (fonte única para app, back-office e Functions)
 * através do ficheiro gerado `./marca.gerada.js`. Para um rebrand:
 *   1. edita packages/marca/marca.json
 *   2. corre `npm run marca:gerar` na raiz do monorepo
 * Aqui definem-se só os temas (claro/escuro) e as cores de interface.
 *
 * Nenhum outro ficheiro da app deve conter cores "hardcoded": todos os
 * ecrãs e componentes obtêm as cores através do hook `useTema()`
 * (ver src/context/ContextoTema.js), que devolve o conjunto certo
 * consoante o tema activo (claro ou escuro).
 *
 * Contraste: o verde-lima é CLARO. Por isso:
 *   - sobre fundos preenchidos com `primary` usa SEMPRE `textOnPrimary` (preto);
 *   - para texto/ícones/bordas de acento sobre o fundo da app usa `primaryText`
 *     (verde escuro acessível no tema claro, verde-lima no tema escuro).
 * =============================================================
 */
import { marca } from './marca.gerada';

// ----- MARCA (vem de packages/marca/marca.json) ---------------
const verdeMarca = marca.cores.verde; // verde-lima oficial (logo, botões, destaques)
const pretoMarca = marca.cores.preto; // preto oficial (texto, fundo escuro, texto sobre verde)

// Escala derivada do verde da marca (tons para estados, fundos suaves,
// texto sobre fundo claro, etc.). verde200/300 são os tons dos quadrados
// do padrão da identidade.
const paleta = {
  verde50: marca.cores.verde50,
  verde100: marca.cores.verde100,
  verde200: marca.cores.verde200, // quadrado claro do padrão
  verde300: marca.cores.verde300, // quadrado médio do padrão
  verde500: verdeMarca,
  verde600: marca.cores.verde600, // texto/ícone verde sobre fundo CLARO (contraste 5:1 sobre branco)
  verde700: marca.cores.verde700,
  verdeEscuro: marca.cores.verdeEscuro, // fundo verde-escuro para o tema escuro

  branco: '#FFFFFF',

  // Neutros (cinzentos) - apoiam texto e divisórias, não são "cor de marca"
  cinza25: '#FAFAFA',
  cinza50: '#F5F5F5',
  cinza100: '#EEEEEE',
  cinza200: '#E1E1E1',
  cinza300: '#C8C8C8',
  cinza400: '#9A9A9A',
  cinza500: '#6E6E6E',
  cinza600: '#4A4A4A',
  preto: pretoMarca,

  // Neutros para o tema escuro
  chumbo900: pretoMarca,
  chumbo800: '#212121',
  chumbo700: '#2A2A2A',
  chumbo600: '#343434',
  chumbo500: '#444444',
  cinzaClaro: '#B8B8B8',
  cinzaMedio: '#8C8C8C',

  // Feedback mínimo indispensável (erros/avisos em formulários)
  vermelho: '#DC2626',
  vermelhoSuave: '#3A1E1E',
  vermelhoSuaveClaro: '#FBEAEA',
  ambar: '#D97706',

  // Tom suave pontual (banner de resumo semanal da Home e faixa dos parceiros):
  // tinta verde muito clara da escala da marca, definida aqui para nunca
  // ficar "hardcoded" num ecrã. (Nome histórico `creme` mantido por compatibilidade.)
  creme: '#F1FFDE',
};

// ---- Tema claro (padrão) ----
export const coresClaro = {
  // Marca
  primary: paleta.verde500, // preenchimentos (botões, selos, barras)
  primaryText: paleta.verde600, // texto/ícones/bordas de acento sobre o fundo da app
  primarySoft: paleta.verde50,
  primaryLight: paleta.verde100,
  primaryMid: paleta.verde300,
  primaryDark: paleta.verde600,
  primaryDarker: paleta.verde700,

  // Fundos
  background: paleta.branco,
  // Antes igual a `background` (branco) - os cartões só se distinguiam
  // por causa da sombra. Sem sombras, precisam de um tom mesmo muito
  // subtil próprio para continuarem legíveis como um bloco à parte.
  surface: paleta.cinza25,
  surfaceAlt: paleta.cinza50,
  overlay: 'rgba(25,25,25,0.45)',
  // Etiquetas/botões translúcidos por cima de fotos e vídeos (contador, play, duração).
  sobreMidia: 'rgba(0,0,0,0.55)',
  // Faixa dos logótipos dos parceiros (Fezada). Os logótipos reais são desenhados para
  // fundo claro, por isso a faixa fica creme nos DOIS temas (como no design de referência).
  faixaParceiros: paleta.creme,
  textoSobreFaixa: paleta.preto,

  // Linhas/divisórias (usadas com muita moderação - design flat)
  border: paleta.cinza200,
  divider: paleta.cinza100,

  // Texto
  textPrimary: paleta.preto,
  textSecondary: paleta.cinza500,
  textMuted: paleta.cinza400,
  textOnPrimary: paleta.preto, // texto/ícones sobre `primary` (verde-lima é claro)
  textDisabled: paleta.cinza300,

  // Feedback
  success: paleta.verde600,
  successSoft: paleta.verde50,
  error: paleta.vermelho,
  errorSoft: paleta.vermelhoSuaveClaro,
  warning: paleta.ambar,

  // Base
  white: paleta.branco,
  black: paleta.preto,
  transparent: 'transparent',

  // Tom pontual do banner de resumo semanal na Home - ver nota em `paleta.creme`.
  promoSoft: paleta.creme,

  // Indicador do separador activo no menu inferior. A barra é sempre escura
  // (`black`) nos dois temas, por isso o destaque é um branco translúcido -
  // aqui, um cinzento suave sobre a barra, como no design de referência.
  tabActivaFundo: 'rgba(255,255,255,0.18)',
  tabActivaBorda: 'transparent',

  // Fundo do botão-seletor escuro (ex.: tipo de actividade em "Pra cima
  // deles"), com texto/ícone brancos. No tema claro é o preto da paleta.
  seletorFundo: paleta.preto,
};

// ---- Tema escuro ----
export const coresEscuro = {
  // Marca (o verde-lima mantém-se; no escuro serve também de cor de texto/acento)
  primary: paleta.verde500,
  primaryText: paleta.verde500,
  primarySoft: paleta.chumbo700,
  primaryLight: paleta.verdeEscuro,
  primaryMid: paleta.verde500,
  primaryDark: paleta.verde300,
  primaryDarker: paleta.verde100,

  // Fundos
  background: paleta.chumbo900,
  surface: paleta.chumbo800,
  surfaceAlt: paleta.chumbo700,
  overlay: 'rgba(0,0,0,0.6)',
  // Etiquetas/botões translúcidos por cima de fotos e vídeos (contador, play, duração).
  sobreMidia: 'rgba(0,0,0,0.55)',
  // Faixa dos logótipos dos parceiros (Fezada). Os logótipos reais são desenhados para
  // fundo claro, por isso a faixa fica creme nos DOIS temas (como no design de referência).
  faixaParceiros: paleta.creme,
  textoSobreFaixa: paleta.preto,

  // Linhas/divisórias
  border: paleta.chumbo600,
  divider: paleta.chumbo600,

  // Texto
  textPrimary: paleta.branco,
  textSecondary: paleta.cinzaClaro,
  textMuted: paleta.cinzaMedio,
  textOnPrimary: paleta.preto,
  textDisabled: paleta.chumbo500,

  // Feedback
  success: paleta.verde500,
  successSoft: paleta.chumbo700,
  error: '#F87171',
  errorSoft: paleta.vermelhoSuave,
  warning: '#FBBF24',

  // Base
  white: paleta.branco,
  black: paleta.preto,
  transparent: 'transparent',

  // Sem "creme" próprio no tema escuro (destoaria do resto dos fundos
  // escuros) - cai para um neutro escuro já usado noutros painéis.
  promoSoft: paleta.chumbo700,

  // Indicador do separador activo no menu inferior. No tema escuro a barra
  // (#191919) quase se confunde com o fundo do ecrã e com o resto da UI, por
  // isso o branco translúcido é mais discreto e ganha um contorno verde-lima
  // fino para continuar inequívoco sem "gritar".
  tabActivaFundo: 'rgba(255,255,255,0.12)',
  tabActivaBorda: 'rgba(124,255,7,0.60)',

  // Fundo do botão-seletor escuro (ex.: tipo de actividade em "Pra cima
  // deles"). No tema escuro o preto da paleta (#191919) quase não se distingue
  // do fundo das folhas (#191919), por isso sobe um degrau (chumbo600).
  seletorFundo: paleta.chumbo600,
};

// Export por omissão: tema claro (usado apenas como fallback estático;
// dentro de componentes usa sempre `useTema()` para reagir à troca de tema).
export const cores = coresClaro;
export default cores;