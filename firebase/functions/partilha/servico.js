'use strict';
const M = require('./modelo');

/**
 * Resolve um caminho de partilha (`/convite/CODIGO`, `/p/ID`) no que se pode MOSTRAR a quem não tem sessão (Fase 14).
 * Devolve sempre uma página: o que não for público, não existir ou estiver mal formado cai no cartão genérico (mesmo HTML), para a
 * resposta não revelar se uma publicação privada existe.
 *
 * Dependências injectadas: db, convites (resumoPublico), dominio, lojas { play, apple }.
 */
function criarServicoPartilha({ db, convites, dominio = 'deeko.com', lojas = {} }) {
  const base = `https://${dominio}`;

  async function resolver(caminho) {
    const rota = M.interpretarCaminho(caminho);
    const generica = () => ({ estado: rota ? 200 : 404, html: M.paginaHtml({ cartao: M.CARTAO_GENERICO, dominio, urlCanonico: `${base}/`, lojas }), cacheS: rota ? 60 : 0 });
    if (!rota) return generica();

    if (rota.tipo === 'convite') {
      const resumo = await convites.resumoPublico(rota.id);
      if (!resumo) return generica();
      return {
        estado: 200,
        html: M.paginaHtml({
          cartao: M.cartaoConvite(resumo), dominio, urlCanonico: `${base}/convite/${resumo.codigo}`, codigo: resumo.codigo, caminhoApp: `convite/${resumo.codigo}`, lojas,
        }),
        cacheS: 300,
      };
    }

    // publicação
    const snap = await db.doc(`publicacoes/${rota.id}`).get();
    if (!snap.exists) return generica();
    const p = snap.data();
    if (p.estado !== 'ACTIVA' || p.visibilidade !== 'PUBLICA' || !p.autorId) return generica();
    const autor = await db.doc(`perfisPublicos/${p.autorId}`).get();
    if (!autor.exists || autor.data().suspenso === true || autor.data().perfilPublico === false) return generica();
    return {
      estado: 200,
      html: M.paginaHtml({ cartao: M.cartaoPublicacao(p), dominio, urlCanonico: `${base}/p/${rota.id}`, caminhoApp: `p/${rota.id}`, lojas }),
      cacheS: 300,
    };
  }

  return { resolver };
}

module.exports = { criarServicoPartilha };
