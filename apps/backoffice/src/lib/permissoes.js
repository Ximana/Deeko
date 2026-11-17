/**
 * Que secções cada papel vê no menu. É só COSMÉTICO: a segurança real está nas regras do
 * Firestore e nas Functions (functions/admin/papeis.js). Mantém as duas listas coerentes.
 */
export const SECCOES = [
  { id: 'painel', rota: '/', rotulo: 'Painel', papeis: ['admin', 'moderador', 'parceiros'] },
  { id: 'desafios', rota: '/desafios/', rotulo: 'Desafios', papeis: ['admin'] },
  { id: 'conquistas', rota: '/conquistas/', rotulo: 'Conquistas', papeis: ['admin'] },
  { id: 'parceiros', rota: '/parceiros/', rotulo: 'Parceiros', papeis: ['admin', 'parceiros'] },
  { id: 'recompensas', rota: '/recompensas/', rotulo: 'Recompensas', papeis: ['admin', 'parceiros'] },
  { id: 'balcao', rota: '/balcao/', rotulo: 'Balcão (validar resgates)', papeis: ['admin', 'parceiros', 'balcao'] },
  { id: 'resgates', rota: '/resgates/', rotulo: 'Resgates', papeis: ['admin', 'parceiros'] },
  { id: 'pagamentos', rota: '/pagamentos/', rotulo: 'Pagamentos', papeis: ['admin'] },
  { id: 'eventosPagos', rota: '/eventos-pagos/', rotulo: 'Eventos pagos (repasses)', papeis: ['admin'] },
  { id: 'convites', rota: '/convites/', rotulo: 'Convites', papeis: ['admin', 'moderador'] },
  { id: 'pesquisa', rota: '/pesquisa/', rotulo: 'Pesquisa (índice)', papeis: ['admin'] },
  { id: 'regras', rota: '/regras/', rotulo: 'Regras de pontos', papeis: ['admin'] },
  { id: 'planos', rota: '/planos/', rotulo: 'Planos e preços', papeis: ['admin'] },
  { id: 'subscricoes', rota: '/subscricoes/', rotulo: 'Subscrições', papeis: ['admin'] },
  { id: 'publicidade', rota: '/publicidade/', rotulo: 'Publicidade', papeis: ['admin'] },
  { id: 'sinalizadas', rota: '/sinalizadas/', rotulo: 'Actividades sinalizadas', papeis: ['admin', 'moderador'] },
  { id: 'moderacao', rota: '/moderacao/', rotulo: 'Denúncias', papeis: ['admin', 'moderador'] },
  { id: 'matangas', rota: '/matangas/', rotulo: 'Matangas', papeis: ['admin', 'moderador'] },
  { id: 'eventos', rota: '/eventos/', rotulo: 'Eventos', papeis: ['admin', 'moderador'] },
  { id: 'ranking', rota: '/ranking/', rotulo: 'Ranking', papeis: ['admin'] },
  { id: 'notificacoes', rota: '/notificacoes/', rotulo: 'Notificações', papeis: ['admin'] },
  { id: 'utilizadores', rota: '/utilizadores/', rotulo: 'Utilizadores', papeis: ['admin', 'moderador'] },
  { id: 'auditoria', rota: '/auditoria/', rotulo: 'Auditoria', papeis: ['admin'] },
  { id: 'equipa', rota: '/equipa/', rotulo: 'Equipa e papéis', papeis: ['admin'] },
];

export const temAlgumPapel = papeis => Object.values(papeis ?? {}).some(v => v === true);
export const podeVer = (papeis, seccao) => seccao.papeis.some(p => papeis?.[p] === true);
export const seccoesDe = papeis => SECCOES.filter(s => podeVer(papeis, s));
export const seccaoDaRota = (caminho, lista = SECCOES) => {
  const c = caminho.endsWith('/') ? caminho : `${caminho}/`;
  return lista.find(s => s.rota === c || (s.rota !== '/' && c.startsWith(s.rota)));
};
