import React, { useCallback, useMemo, useState } from 'react';
import { View, FlatList, StyleSheet } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Texto as Text, Cabecalho, Cartao, BotaoIcone, Botao, Chip, EstadoVazio } from '../../components';
import { espacamento, tipografia } from '../../theme';
import { useTema } from '../../context/ContextoTema';
import { useAutenticacao } from '../../context/ContextoAutenticacao';
import useListaPaginada from '../../utils/useListaPaginada';
import { ESTADO_INSCRICAO } from '../../utils/comunidade';
import { contagemInscritos, inscritoVisivel, subtituloInscrito } from '../../utils/eventosPagos';
import {
  aprovarInscricao, listarInscritos, marcarPresencaDe, obterCodigoDePresenca, obterEvento, recusarInscricao, renovarCodigoDePresenca,
} from '../../services/firebase';
import { LinhaPessoa, confirmar, useAccao } from './componentesComunidade';

const FILTROS = [
  { chave: 'TODOS', label: 'Todos' },
  { chave: 'CONFIRMADA', label: 'Confirmados' },
  { chave: 'PENDENTE', label: 'Pendentes' },
];
const FILTROS_PAGO = [
  { chave: 'TODOS', label: 'Todos' },
  { chave: 'CONFIRMADA', label: 'Confirmados' },
  { chave: 'PENDENTE', label: 'A pagar' },
];

/**
 * Inscritos de um evento (confirmados / pendentes). Quem está inscrito vê quem mais vai; só o organizador vê o código
 * de presença, aprova/recusa pendentes e marca presenças à mão.
 * Evento PAGO (Fase 13): «pendentes» são vagas reservadas a aguardar pagamento (não há aprovação) e só o organizador as vê;
 * os números do cabeçalho são os REAIS (confirmados = pagos, pendentes = por pagar), vindos dos contadores do servidor.
 */
export default function EcraListaInscritosReal({ navigation, route }) {
  const { cores } = useTema();
  const styles = useMemo(() => criarEstilos(cores), [cores]);
  const { utilizador } = useAutenticacao();
  const uid = utilizador?.id;
  const { id } = route.params ?? {};
  const { aTrabalhar, executar } = useAccao();
  const [evento, setEvento] = useState(null);
  const [codigo, setCodigo] = useState(null);
  const [filtro, setFiltro] = useState('TODOS');

  const lista = useListaPaginada(({ cursor }) => listarInscritos(id, { cursor }), [id]);

  const carregarEvento = useCallback(async () => {
    const e = await obterEvento(uid, id).catch(() => null);
    setEvento(e);
    if (e?.eOrganizador) setCodigo(await obterCodigoDePresenca(id).catch(() => null));
  }, [uid, id]);

  useFocusEffect(useCallback(() => { carregarEvento(); lista.recarregar({ silencioso: true }); // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [carregarEvento]));

  const refrescar = async () => { await carregarEvento(); lista.recarregar({ silencioso: true }); };
  const organizador = !!evento?.eOrganizador;
  const pago = (evento?.preco ?? 0) > 0;
  const itens = lista.itens.filter(i => inscritoVisivel(i, filtro, { organizador }));
  const contagem = contagemInscritos(evento);

  const novoCodigo = () => confirmar('Gerar novo código', 'O código actual deixa de funcionar.', 'Gerar', () =>
    executar(() => renovarCodigoDePresenca(id), { erro: 'Não foi possível gerar o código', aoConcluir: r => setCodigo(r.codigo) }));

  const cabecalho = (
    <View>
      {organizador && codigo ? (
        <Cartao style={styles.codigoCartao}>
          <View style={{ flex: 1 }}>
            <Text style={[tipografia.caption, { color: cores.textSecondary }]}>CÓDIGO DE PRESENÇA</Text>
            <Text style={styles.codigo} accessibilityLabel={`Código de presença ${codigo.split('').join(' ')}`}>{codigo}</Text>
            <Text style={[tipografia.caption, { color: cores.textMuted }]}>Diz este código a quem está no evento. Abre 1 h antes.</Text>
          </View>
          <BotaoIcone name="refresh-cw" onPress={novoCodigo} accessibilityLabel="Gerar novo código" />
        </Cartao>
      ) : null}
      {evento ? (
        <Text style={[tipografia.bodySmall, styles.resumo]}>
          {pago
            ? `${contagem.confirmados} confirmados${organizador && contagem.aguardaPagamento ? ` · ${contagem.aguardaPagamento} a aguardar pagamento` : ''} · ${contagem.presentes} presentes · vagas ${evento.capacidade}`
            : `${contagem.total} inscritos · ${contagem.presentes} presentes${contagem.pendentes ? ` · ${contagem.pendentes} pendentes` : ''} · vagas ${evento.capacidade}`}
        </Text>
      ) : null}
      <View style={styles.filtros}>
        {(pago ? FILTROS_PAGO : FILTROS).map(f => <Chip key={f.chave} label={f.label} activo={filtro === f.chave} onPress={() => setFiltro(f.chave)} />)}
      </View>
    </View>
  );

  return (
    <View style={{ flex: 1, backgroundColor: cores.background }}>
      <Cabecalho title="Inscritos" subtitle={evento?.titulo} onBack={() => navigation.goBack()} />
      <FlatList
        data={itens}
        keyExtractor={i => i.id}
        contentContainerStyle={styles.lista}
        ListHeaderComponent={cabecalho}
        onEndReached={lista.maisAdiante}
        onEndReachedThreshold={0.4}
        onRefresh={refrescar}
        refreshing={lista.aActualizar}
        ListEmptyComponent={lista.erro
          ? <EstadoVazio icon="lock" title="Sem acesso" description="Só quem está inscrito vê a lista de inscritos." />
          : <Text style={[tipografia.bodySmall, styles.vazio]}>{lista.aCarregar ? 'A carregar…' : 'Ainda ninguém nesta lista.'}</Text>}
        renderItem={({ item }) => (
          <LinhaPessoa
            nome={item.nome}
            avatarUrl={item.avatarUrl}
            subtitulo={subtituloInscrito(item)}
          >
            {organizador && item.estado === ESTADO_INSCRICAO.PENDENTE && !item.aguardaPagamento ? (
              <View style={styles.accoes}>
                <BotaoIcone name="check" onPress={() => executar(() => aprovarInscricao(id, item.id), { erro: 'Não foi possível aprovar', aoConcluir: refrescar })} accessibilityLabel={`Aprovar ${item.nome}`} />
                <BotaoIcone name="x" onPress={() => executar(() => recusarInscricao(id, item.id), { erro: 'Não foi possível recusar', aoConcluir: refrescar })} accessibilityLabel={`Recusar ${item.nome}`} />
              </View>
            ) : null}
            {organizador && item.estado === ESTADO_INSCRICAO.CONFIRMADA && !item.presente && !item.organizador ? (
              <Botao title="Presente" variant="secondary" disabled={aTrabalhar} onPress={() => executar(() => marcarPresencaDe(id, item.id), { erro: 'Não foi possível marcar a presença', aoConcluir: refrescar })} style={styles.botaoPresente} />
            ) : null}
          </LinhaPessoa>
        )}
      />
    </View>
  );
}

const criarEstilos = (cores) => StyleSheet.create({
  lista: { paddingHorizontal: espacamento.lg, paddingBottom: espacamento.xxxl },
  codigoCartao: { flexDirection: 'row', alignItems: 'center', backgroundColor: cores.primarySoft, marginBottom: espacamento.md },
  codigo: { ...tipografia.h2, letterSpacing: 4, marginVertical: 2 },
  resumo: { color: cores.textSecondary, marginBottom: espacamento.sm },
  filtros: { flexDirection: 'row', marginBottom: espacamento.sm },
  accoes: { flexDirection: 'row', gap: espacamento.xs },
  botaoPresente: { minWidth: 92 },
  vazio: { color: cores.textMuted, textAlign: 'center', paddingVertical: espacamento.lg },
});
