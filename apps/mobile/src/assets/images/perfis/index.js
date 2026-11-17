/**
 * FOTOS DE PERFIL ESTÁTICAS (guardadas no projecto).
 *
 * A app NÃO vai buscar rostos a serviços automáticos: cada pessoa usa uma
 * imagem desta pasta. Por agora são silhuetas neutras (placeholders) - para
 * pôr a foto real, substitui o ficheiro com o MESMO NOME (ex.: `u2.png`) e a
 * app passa a usá-la. O Metro precisa de `require` estáticos, por isso uma
 * pessoa nova tem de ser acrescentada aqui.
 *
 * Ver LEIA-ME.md nesta pasta.
 */
export const PERFIL_PADRAO = require('./padrao.png');

export const PERFIS = {
  u2: require('./u2.png'),
  u3: require('./u3.png'),
  u4: require('./u4.png'),
  u5: require('./u5.png'),
  u6: require('./u6.png'),
  u7: require('./u7.png'),
  u8: require('./u8.png'),
  u9: require('./u9.png'),
};

export default PERFIS;
