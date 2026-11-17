// ---------------------------------------------------------------------
// ESPAÇO DE PUBLICIDADE ("Publicite aqui!") - abaixo do menu inferior
// ---------------------------------------------------------------------
// Aparece em TODAS as telas da app. Para activar/desactivar, mexe só em
// `ACTIVA` (true = aparece, false = desaparece e a app ocupa o ecrã todo).
// Instruções completas: ver docs/PUBLICIDADE.md .
//
// DECISÃO DA FASE 12: faixa PRÓPRIA (vendida directamente), não rede de anúncios (AdMob). As campanhas gerem-se no back-office ›
// Publicidade (`anuncios`); o que está aqui é o texto da CASA, usado quando não há nenhuma campanha activa, e o interruptor geral.
// Razões e o caminho para uma rede mais tarde: docs/PUBLICIDADE.md.
export const PUBLICIDADE = {
  // true = mostra o espaço | false = remove-o de todas as telas.
  ACTIVA: true,

  // Texto mostrado no espaço (enquanto não houver um anúncio real).
  TEXTO: 'Publicite aqui!',

  // Altura do espaço, em dp (sem contar a área segura do telemóvel).
  ALTURA: 56,

  // Endereço aberto ao tocar no espaço (ex.: 'https://wa.me/244900000000' ou
  // 'mailto:publicidade@deeko.com'). null = não faz nada ao tocar.
  LINK: null,
};

// Quando o espaço está activo, é ELE que fica encostado ao fundo do ecrã e
// trata da área segura inferior (barra de gestos). Por isso os componentes
// acima dele (menu inferior, ecrãs de login...) usam esta função em vez de
// `insets.bottom` - assim não há espaço a mais, com ou sem publicidade.
export const insetInferior = insets => (PUBLICIDADE.ACTIVA ? 0 : insets.bottom);
