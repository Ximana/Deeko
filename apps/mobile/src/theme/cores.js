/**
 * =============================================================
 *  ARQUIVO DE CORES - ÚNICA FONTE DA IDENTIDADE VISUAL DA APP
 * =============================================================
 * Identidade Deeko: VERMELHO (#FF073A) + preto (#191919) + branco.
 * Tudo o resto (cinzentos, feedback) é neutro/UI e serve só de apoio
 * à leitura - não faz parte da identidade visual.
 *
 * MONOREPO: as cores da MARCA (o vermelho, o preto e a escala primaria*) vêm de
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
 * Contraste: o vermelho vivo (#FF073A) dá só 3,9:1 com branco e 4,5:1 com o preto da marca. Por isso:
 *   - sobre fundos preenchidos com `primary` usa SEMPRE `textOnPrimary` (branco, texto em negrito);
 *   - para texto/ícones/bordas de acento sobre o fundo da app usa `primaryText`
 *     (vermelho escuro #D6002F, 5,4:1, no tema claro; #FF5050, 5,5:1, no tema escuro).
 *   - o vermelho também é a cor de erro: por isso o "sucesso" é neutro (preto/branco), nunca vermelho.
 * =============================================================
 */
import { marca } from './marca.gerada';

// ----- MARCA (vem de packages/marca/marca.json) ---------------
const primariaMarca = marca.cores.primaria; // vermelho oficial (logo, botões, destaques)
const pretoMarca = marca.cores.preto; // preto oficial (texto e fundo escuro)
const sobrePrimaria = marca.cores.sobrePrimaria; // texto/ícones sobre o vermelho (branco)

// Escala derivada do vermelho da marca (tons para estados, fundos suaves,
// texto sobre fundo claro, etc.). primaria200/300 são os tons dos quadrados
// do padrão da identidade.
const paleta = {
  primaria50: marca.cores.primaria50,
  primaria100: marca.cores.primaria100,
  primaria200: marca.cores.primaria200, // quadrado claro do padrão (#FF9999)
  primaria300: marca.cores.primaria300, // quadrado médio do padrão (#FF5050)
  primaria500: primariaMarca,
  primaria600: marca.cores.primaria600, // texto/ícone vermelho sobre fundo CLARO (contraste 5,4:1 sobre branco)
  primaria700: marca.cores.primaria700,
  primariaEscura: marca.cores.primariaEscura, // fundo vermelho muito escuro para o tema escuro

  branco: '#FFFFFF',
  sobrePrimaria,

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
  // tinta vermelha muito clara da escala da marca, definida aqui para nunca
  // ficar "hardcoded" num ecrã. (Nome histórico `creme` mantido por compatibilidade.)
  creme: '#FFF0F3',
};

// ---- Tema claro (padrão) ----
export const coresClaro = {
  // Marca
  primary: paleta.primaria500, // preenchimentos (botões, selos, barras)
  primaryText: paleta.primaria600, // texto/ícones/bordas de acento sobre o fundo da app
  primarySoft: paleta.primaria50,
  primaryLight: paleta.primaria100,
  primaryMid: paleta.primaria300,
  primaryDark: paleta.primaria600,
  primaryDarker: paleta.primaria700,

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
  textOnPrimary: paleta.sobrePrimaria, // texto/ícones sobre `primary` (branco sobre o vermelho)
  textDisabled: paleta.cinza300,

  // Feedback
  // Sucesso NEUTRO: o vermelho da marca é parecido com o de erro e não pode significar "ok".
  success: paleta.preto,
  successSoft: paleta.cinza100,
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
  // Marca (o vermelho mantém-se nos preenchimentos; como texto/acento usa o tom #FF5050)
  primary: paleta.primaria500,
  primaryText: paleta.primaria300,
  primarySoft: paleta.chumbo700,
  primaryLight: paleta.primariaEscura,
  primaryMid: paleta.primaria500,
  primaryDark: paleta.primaria300,
  primaryDarker: paleta.primaria100,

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
  textOnPrimary: paleta.sobrePrimaria,
  textDisabled: paleta.chumbo500,

  // Feedback
  success: paleta.branco,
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
  // isso o branco translúcido é mais discreto e ganha um contorno vermelho
  // fino para continuar inequívoco sem "gritar".
  tabActivaFundo: 'rgba(255,255,255,0.12)',
  tabActivaBorda: 'rgba(255,7,58,0.60)',

  // Fundo do botão-seletor escuro (ex.: tipo de actividade em "Pra cima
  // deles"). No tema escuro o preto da paleta (#191919) quase não se distingue
  // do fundo das folhas (#191919), por isso sobe um degrau (chumbo600).
  seletorFundo: paleta.chumbo600,
};

// Export por omissão: tema claro (usado apenas como fallback estático;
// dentro de componentes usa sempre `useTema()` para reagir à troca de tema).
export const cores = coresClaro;
export default cores;