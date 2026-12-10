/**
 * Tipografia da app.
 *
 * Fonte escolhida: Manrope - um grotesco moderno e geométrico, com
 * números tabulares muito legíveis (importante para pontos/km/tempo)
 * e um traço mais distinto do que fontes já muito usadas noutras apps
 * de fitness/gamificação (ex: Poppins, Inter). Licença SIL Open Font
 * License - pode ser embutida livremente na app (ver assets/fonts/OFL.txt).
 *
 * Os ficheiros (.otf) já estão em src/assets/fonts. Falta só o linking
 * nativo - ver src/assets/fonts/LEIA-ME.md.
 * Enquanto o linking não for feito, o RN faz fallback silencioso para
 * a fonte do sistema - a app funciona, só não fica com o visual final.
 */
import { Platform } from 'react-native';

export const fontFamily = {
  regular: Platform.select({ default: 'Manrope-Regular' }),
  medium: Platform.select({ default: 'Manrope-Medium' }),
  semiBold: Platform.select({ default: 'Manrope-Semibold' }),
  bold: Platform.select({ default: 'Manrope-Bold' }),
  extraBold: Platform.select({ default: 'Manrope-ExtraBold' }),
};

export const tipografia = {
  fontFamily,
  display: { fontFamily: fontFamily.extraBold, fontSize: 32, lineHeight: 38 },
  h1: { fontFamily: fontFamily.bold, fontSize: 26, lineHeight: 32 },
  h2: { fontFamily: fontFamily.semiBold, fontSize: 21, lineHeight: 27 },
  h3: { fontFamily: fontFamily.semiBold, fontSize: 17, lineHeight: 23 },
  subtitle: { fontFamily: fontFamily.medium, fontSize: 15, lineHeight: 21 },
  body: { fontFamily: fontFamily.regular, fontSize: 15, lineHeight: 22 },
  bodySmall: { fontFamily: fontFamily.regular, fontSize: 13, lineHeight: 19 },
  caption: { fontFamily: fontFamily.medium, fontSize: 12, lineHeight: 16 },
  button: { fontFamily: fontFamily.semiBold, fontSize: 15, lineHeight: 20 },
  // Peso mais forte (ExtraBold) para números de destaque - pontos, km,
  // tempo - para se distinguirem claramente do resto do texto.
  statNumber: { fontFamily: fontFamily.extraBold, fontSize: 30, lineHeight: 34 },

  // Texto das publicações e comentários: só 3 estilos (uma família, dois
  // pesos, dois tamanhos) para tudo ficar uniforme e simples de ler.
  //  - titulo: nomes, título do desafio e valores (Km, ritmo)
  //  - corpo:  descrição do post e texto dos comentários
  //  - apoio:  data/local, rótulos e contadores
  //  - destaque: título da publicação (ver abaixo)
  post: {
    titulo: { fontFamily: fontFamily.semiBold, fontSize: 15, lineHeight: 21 },
    corpo: { fontFamily: fontFamily.regular, fontSize: 15, lineHeight: 22 },
    apoio: { fontFamily: fontFamily.regular, fontSize: 13, lineHeight: 19 },
    //  - destaque: o TÍTULO da publicação/dica. Hierarquia por tamanho (16 vs 15) e peso (bold vs semibold), sem exagero:
    //    o título lê-se primeiro, mas sem competir com o nome do autor nem com os números.
    destaque: { fontFamily: fontFamily.bold, fontSize: 16, lineHeight: 22, letterSpacing: -0.1 },
  },
};

export default tipografia;
