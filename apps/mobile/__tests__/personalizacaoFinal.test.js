/**
 * Pedidos finais: percurso completo no mapa, planos personalizáveis, detalhes facultativos da actividade,
 * conquistas com data/km e só duas formas de pagamento.
 */
import { limitesParaCamera } from '../src/components/MapaPercurso';
import { normalizarPlano, rotuloMetodo } from '../src/utils/subscricao';
import { METODOS_PAGAMENTO } from '../src/config/subscricao';
import { construirActividade, camposDoDocumento } from '../src/utils/actividadeModelo';
import { converterConquista } from '../src/services/firebase/desafios';
import { PREFERENCIAS_OMISSAO } from '../src/services/firebase/perfil';

jest.mock('react-native-maplibre-gl', () => ({}), { virtual: true });

describe('mapa: enquadra o percurso inteiro', () => {
  test('limites contêm todos os pontos (largos e estreitos)', () => {
    const pontos = [
      { latitude: -8.80, longitude: 13.20 }, { latitude: -8.81, longitude: 13.35 }, { latitude: -8.79, longitude: 13.10 },
    ];
    expect(limitesParaCamera(pontos)).toEqual({ sw: [13.10, -8.81], ne: [13.35, -8.79] });
  });
  test('percurso quase parado ganha um mínimo; sem pontos suficientes não há limites', () => {
    const l = limitesParaCamera([{ latitude: -8.8, longitude: 13.2 }, { latitude: -8.8, longitude: 13.2 }]);
    expect(l.ne[1] - l.sw[1]).toBeGreaterThanOrEqual(0.001);
    expect(limitesParaCamera([{ latitude: 1, longitude: 1 }])).toBeNull();
    expect(limitesParaCamera([])).toBeNull();
  });
});

describe('planos personalizáveis', () => {
  test('mantém os campos do back-office só quando vêm preenchidos', () => {
    expect(normalizarPlano({ id: 'm', nome: 'Mensal', preco: 1500, duracaoDias: 30 })).toEqual({ id: 'm', nome: 'Mensal', preco: 1500, duracaoDias: 30 });
    expect(normalizarPlano({
      id: 'm', nome: 'Mensal', preco: 1500, duracaoDias: 30, descricao: 'Ideal', etiqueta: 'Mais popular', precoOriginal: 2000, beneficios: ['A', 'B', 7],
    })).toEqual({ id: 'm', nome: 'Mensal', preco: 1500, duracaoDias: 30, descricao: 'Ideal', etiqueta: 'Mais popular', precoOriginal: 2000, beneficios: ['A', 'B'] });
  });
  test('preço antigo que não é maior que o actual é ignorado', () => {
    expect(normalizarPlano({ id: 'm', nome: 'M', preco: 1500, duracaoDias: 30, precoOriginal: 1000 }).precoOriginal).toBeUndefined();
  });
});

describe('pagamentos: só Multicaixa Express e referência', () => {
  test('opções e nome de pagamentos antigos', () => {
    expect(METODOS_PAGAMENTO.map(m => m.id)).toEqual(['MULTICAIXA_EXPRESS', 'REFERENCIA']);
    expect(rotuloMetodo('TRANSFERENCIA')).toBe('Transferência bancária');
  });
});

describe('detalhes facultativos da actividade', () => {
  const base = { id: 'u1-a', utilizadorId: 'u1', tipo: 'CORRIDA', inicioMs: Date.now() - 3600000, fimMs: Date.now(), duracaoSeg: 3600, distanciaKm: 10 };
  test('sem detalhes o documento fica igual ao de antes', () => {
    const { actividade } = construirActividade(base);
    expect(actividade).not.toHaveProperty('descricao');
    expect(camposDoDocumento(actividade)).not.toHaveProperty('dificuldade');
    expect(camposDoDocumento(actividade)).not.toHaveProperty('dispositivos');
  });
  test('com detalhes: limpa, limita e entra no documento', () => {
    const { actividade } = construirActividade({
      ...base, descricao: '  Correu bem  ', dificuldade: 'DIFICIL', dispositivos: ['Relógio', ' Relógio ', 'Telemóvel', 3, 'a', 'b', 'c', 'd'],
    });
    expect(actividade.descricao).toBe('Correu bem');
    expect(actividade.dificuldade).toBe('DIFICIL');
    expect(actividade.dispositivos).toEqual(['Relógio', 'Telemóvel', 'a', 'b', 'c']);
    const doc = camposDoDocumento(actividade);
    expect(doc.descricao).toBe('Correu bem');
    expect(doc.dispositivos).toHaveLength(5);
  });
  test('dificuldade desconhecida é ignorada', () => {
    expect(construirActividade({ ...base, dificuldade: 'IMPOSSIVEL' }).actividade).not.toHaveProperty('dificuldade');
  });
});

describe('conquistas: personalização e km no momento', () => {
  test('converte categoria, cor, mensagem, imagem e km; valores inválidos voltam ao omissão', () => {
    const c = converterConquista('c1', {
      titulo: 'T', icone: 'award', tipo: 'DISTANCIA_TOTAL', limiar: 10, categoria: 'OURO', cor: '#e0a800', mensagem: 'Brutal!',
      imagemUrl: 'https://a.ao/x.png', oculta: true, kmNaConquista: 12.34, distanciaActividadeKm: 5,
    });
    expect(c).toMatchObject({ categoria: 'OURO', mensagem: 'Brutal!', oculta: true, kmNaConquista: 12.34, distanciaActividadeKm: 5 });
    const mau = converterConquista('c2', { titulo: 'T', icone: 'award', tipo: 'DISTANCIA_TOTAL', limiar: 10, categoria: 'DIAMANTE', cor: 'vermelho', imagemUrl: 'http://x' });
    expect(mau).toMatchObject({ categoria: 'BRONZE', cor: null, imagemUrl: null, kmNaConquista: null });
  });
});

describe('preferências novas', () => {
  test('valores por omissão', () => {
    expect(PREFERENCIAS_OMISSAO).toMatchObject({ partilharActividades: true, partilharLocalizacao: true, consentimentoMarketing: false });
  });
});
