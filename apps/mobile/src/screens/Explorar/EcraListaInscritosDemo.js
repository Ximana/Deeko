import React, { useCallback, useMemo, useState } from 'react';
import { View, FlatList, StyleSheet } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Texto as Text, Cabecalho, Avatar, Selo, Chip, EstadoVazio } from '../../components';
import { espacamento, tipografia } from '../../theme';
import { useTema } from '../../context/ContextoTema';
import { useAutenticacao } from '../../context/ContextoAutenticacao';
import { eventos as eventosExemplo, inscritosEventoPorId } from '../../utils/dadosSimulados';
import { obterEventosComEstado } from '../../utils/eventos';
import { obterPagamentoEvento, estadoInscricao } from '../../utils/inscricoesEvento';

const FILTROS = [
  { chave: 'TODOS', label: 'Todos' },
  { chave: 'CONFIRMADA', label: 'Confirmados' },
  { chave: 'PENDENTE', label: 'Pendentes' },
];

const SELO = {
  CONFIRMADA: { label: 'Confirmado', tone: 'primary' },
  PENDENTE: { label: 'Pendente', tone: 'neutral' },
  EXPIRADA: { label: 'Expirada', tone: 'error' },
};

/**
 * Inscritos de um evento (params: { id }) com o estado de cada inscrição:
 * CONFIRMADO (pagou a referência) ou PENDENTE (referência ainda por pagar).
 * O próprio utilizador aparece no topo, com "Tu".
 */
export default function EcraListaInscritosDemo({ navigation, route }) {
  const { cores } = useTema();
  const styles = useMemo(() => criarEstilos(cores), [cores]);
  const { utilizador } = useAutenticacao();
  const { id } = route.params ?? {};
  const [evento, setEvento] = useState(null);
  const [minhaInscricao, setMinhaInscricao] = useState('NAO_INSCRITO');
  const [filtro, setFiltro] = useState('TODOS');

  useFocusEffect(
    useCallback(() => {
      let activo = true;
      (async () => {
        const [todos, pagamento] = await Promise.all([obterEventosComEstado(eventosExemplo), obterPagamentoEvento(id)]);
        const encontrado = todos.find(e => e.id === id) ?? null;
        if (!activo) return;
        setEvento(encontrado);
        setMinhaInscricao(estadoInscricao(encontrado, pagamento));
      })();
      return () => {
        activo = false;
      };
    }, [id]),
  );

  const lista = useMemo(() => {
    const outros = (inscritosEventoPorId[id] ?? []).filter(p => p.id !== utilizador?.id);
    const eu = minhaInscricao !== 'NAO_INSCRITO'
      ? [{ id: utilizador?.id ?? 'eu', nome: utilizador?.nome ?? 'Eu', avatarUrl: utilizador?.avatarUrl ?? null, estado: minhaInscricao, eu: true }]
      : [];
    return [...eu, ...outros];
  }, [id, minhaInscricao, utilizador]);

  const confirmados = lista.filter(p => p.estado === 'CONFIRMADA').length;
  const pendentes = lista.filter(p => p.estado !== 'CONFIRMADA').length;
  const visiveis = lista.filter(p => filtro === 'TODOS' || (filtro === 'CONFIRMADA' ? p.estado === 'CONFIRMADA' : p.estado !== 'CONFIRMADA'));

  return (
    <View style={{ flex: 1, backgroundColor: cores.background }}>
      <Cabecalho
        title="Inscritos"
        subtitle={evento ? evento.titulo : undefined}
        onBack={() => navigation.goBack()}
      />
      <FlatList
        data={visiveis}
        keyExtractor={p => p.id}
        contentContainerStyle={styles.lista}
        ListHeaderComponent={
          <View>
            <Text style={[tipografia.bodySmall, styles.resumo]}>
              {confirmados} {confirmados === 1 ? 'confirmado' : 'confirmados'} · {pendentes} {pendentes === 1 ? 'pendente' : 'pendentes'}
              {evento ? ` · ${evento.participantes}/${evento.capacidade} vagas ocupadas` : ''}
            </Text>
            <Text style={[tipografia.caption, styles.nota]}>
              A inscrição fica confirmada quando o pagamento da referência é recebido.
            </Text>
            <View style={styles.filtros}>
              {FILTROS.map(f => (
                <Chip key={f.chave} label={f.label} activo={filtro === f.chave} onPress={() => setFiltro(f.chave)} />
              ))}
            </View>
          </View>
        }
        ListEmptyComponent={
          <EstadoVazio icon="users" title="Sem inscritos" description="Ainda ninguém aparece nesta lista." />
        }
        renderItem={({ item }) => {
          const selo = SELO[item.estado] ?? SELO.PENDENTE;
          return (
            <View style={styles.linha}>
              <Avatar uri={item.avatarUrl} nome={item.nome} size={44} iconeSemFoto />
              <View style={styles.textos}>
                <Text style={tipografia.subtitle} numberOfLines={1}>
                  {item.nome}{item.eu ? ' (Tu)' : ''}
                </Text>
              </View>
              <Selo label={selo.label} tone={selo.tone} />
            </View>
          );
        }}
      />
    </View>
  );
}

const criarEstilos = (cores) => StyleSheet.create({
  lista: { paddingHorizontal: espacamento.lg, paddingBottom: espacamento.xxxl },
  resumo: { color: cores.textPrimary, marginTop: espacamento.xs },
  nota: { color: cores.textMuted, marginTop: 2, marginBottom: espacamento.md },
  filtros: { flexDirection: 'row', marginBottom: espacamento.sm },
  linha: { flexDirection: 'row', alignItems: 'center', paddingVertical: espacamento.sm },
  textos: { flex: 1, marginLeft: espacamento.md, marginRight: espacamento.sm },
});
