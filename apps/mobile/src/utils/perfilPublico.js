import { NIVEIS } from './niveis';
import { FOTOS_GALERIA } from '../assets/images/galeria';

/**
 * Dados de DEMONSTRAÇÃO do perfil público de uma pessoa (seguidores, fotos,
 * marcas...). Enquanto não há API, são gerados de forma estável a partir do
 * id - a mesma pessoa mostra sempre os mesmos números.
 * TODO API: `GET /utilizadores/:id/perfil` com seguidores, a seguir,
 * actividades, localização, fotos (publicações com média) e melhores marcas.
 */

const LOCAIS = ['Luanda, Kilamba', 'Luanda, Talatona', 'Luanda, Viana', 'Benguela, Lobito', 'Huambo, Centro', 'Luanda, Miramar'];

function hash(texto = '') {
  let h = 7;
  for (let i = 0; i < texto.length; i += 1) h = (h * 31 + texto.charCodeAt(i)) >>> 0;
  return h;
}

// Número estável entre `min` e `max` (inclusive) para uma `semente`.
const entre = (semente, min, max) => min + (hash(semente) % (max - min + 1));

function formatarMarca(segundos) {
  const h = Math.floor(segundos / 3600);
  const m = Math.floor((segundos % 3600) / 60);
  const s = segundos % 60;
  const dois = n => String(n).padStart(2, '0');
  return h > 0 ? `${h}:${dois(m)}:${dois(s)}` : `${m}:${dois(s)}`;
}

/** Nível "de demonstração" de uma pessoa sem nível conhecido. */
export function nivelDemo(id) {
  return NIVEIS[hash(`${id}-nivel`) % NIVEIS.length].nome;
}

/** Estatísticas, local, fotos e melhores marcas de demonstração de uma pessoa. */
export function montarPerfilPublico(id) {
  const ritmoSegKm = entre(`${id}-ritmo`, 4 * 60 + 10, 6 * 60 + 30); // 4:10 a 6:30 por km
  const kmTotais = entre(`${id}-km`, 120, 2400);
  const marca = km => formatarMarca(Math.round(ritmoSegKm * km * (1 + entre(`${id}-${km}`, 0, 6) / 100)));
  return {
    seguidores: entre(`${id}-seg`, 120, 7500),
    aSeguir: entre(`${id}-sigo`, 80, 1900),
    actividades: entre(`${id}-act`, 20, 520),
    local: LOCAIS[hash(`${id}-local`) % LOCAIS.length],
    // Imagens ESTÁTICAS do projecto (src/assets/images/galeria) - placeholders
    // até haver fotos reais; nada de bancos de imagens externos.
    fotos: FOTOS_GALERIA.map((imagem, i) => ({ id: `${id}-foto-${i}`, uri: imagem })),
    estatisticas: {
      kmTotais,
      horasActivas: Math.round((kmTotais * ritmoSegKm) / 3600),
      ritmoMedio: `${formatarMarca(ritmoSegKm)} /km`,
      pontos: kmTotais * 9,
    },
    marcas: [
      { distancia: '1 km', tempo: marca(1) },
      { distancia: '5 km', tempo: marca(5) },
      { distancia: '10 km', tempo: marca(10) },
      { distancia: '21 km', tempo: marca(21) },
    ],
  };
}

export default { montarPerfilPublico, nivelDemo };
