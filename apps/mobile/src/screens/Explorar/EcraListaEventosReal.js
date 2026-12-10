import React, { useCallback, useMemo, useState } from 'react';
import { View, FlatList, StyleSheet } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Cabecalho, Cartao, Texto as Text, Selo, BotaoIcone, EstadoVazio, BannerEvento, Chip, Icone } from '../../components';
import { espacamento, tipografia, raio } from '../../theme';
import { useTema } from '../../context/ContextoTema';
import { useAutenticacao } from '../../context/ContextoAutenticacao';
import { ROTAS } from '../../navigation/rotas';
import useListaPaginada from '../../utils/useListaPaginada';
import { ROTULO_TIPO } from '../../utils/clubes';
import { listarEventos, listarMeusEventos } from '../../services/firebase';
import { formatarPreco, quandoEmLuanda, textoEstadoInscricao, vagasLivres } from '../../utils/comunidade';

const ABAS = [{ chave: 'PROXIMOS', label: 'Próximos' }, { chave: 'MEUS', label: 'Os meus' }];

/** Eventos, gratuitos e pagos (conta real): próximos (paginado) e os meus (inscrito ou organizador). */
export default function EcraListaEventosReal({ navigation }) {
  const { cores } = useTema();
  const styles = useMemo(() => criarEstilos(cores), [cores]);
  const { utilizador } = useAutenticacao();
  const uid = utilizador?.id;
  const [aba, setAba] = useState('PROXIMOS');
  const [meus, setMeus] = useState({ lista: [], carregado: false, erro: null });

  const proximos = useListaPaginada(({ cursor }) => listarEventos(uid, { cursor }), [uid], aba === 'PROXIMOS');

  const carregarMeus = useCallback(async () => {
    try {
      setMeus({ lista: await listarMeusEventos(uid), carregado: true, erro: null });
    } catch {
      setMeus(m => ({ ...m, carregado: true, erro: 'Não foi possível carregar os teus eventos.' }));
    }
  }, [uid]);

  useFocusEffect(useCallback(() => {
    carregarMeus();
    proximos.recarregar({ silencioso: true });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [carregarMeus]));

  const itens = aba === 'MEUS' ? meus.lista : proximos.itens;
  const erro = aba === 'MEUS' ? meus.erro : proximos.erro;
  const aCarregar = aba === 'MEUS' ? !meus.carregado : proximos.aCarregar;

  return (
    <View style={{ flex: 1, backgroundColor: cores.background }}>
      <Cabecalho
        title="Eventos"
        subtitle="Corridas, caminhadas e passeios"
        onBack={() => navigation.goBack()}
        right={<BotaoIcone name="plus" onPress={() => navigation.navigate(ROTAS.CRIAR_EVENTO)} accessibilityLabel="Criar evento" />}
      />
      <FlatList
        data={itens}
        keyExtractor={e => e.id}
        style={styles.flat}
        contentContainerStyle={styles.list}
        ListHeaderComponent={(
          <View style={styles.filtros}>
            {ABAS.map(a => <Chip key={a.chave} label={a.label} activo={aba === a.chave} onPress={() => setAba(a.chave)} />)}
          </View>
        )}
        onRefresh={() => { carregarMeus(); proximos.recarregar({ silencioso: true }); }}
        refreshing={proximos.aActualizar}
        onEndReached={aba === 'PROXIMOS' ? proximos.maisAdiante : undefined}
        onEndReachedThreshold={0.4}
        ListEmptyComponent={
          erro ? <EstadoVazio icon="wifi-off" title="Sem ligação" description={erro} />
            : aCarregar ? <Text style={[tipografia.bodySmall, styles.nota]}>A carregar…</Text>
              : aba === 'MEUS'
                ? <EstadoVazio icon="calendar" title="Ainda não estás em nenhum evento" description="Inscreve-te num evento próximo ou cria o teu." />
                : <EstadoVazio icon="calendar" title="Sem eventos marcados" description="Cria um evento e chama a malta." />
        }
        renderItem={({ item }) => {
          const estado = textoEstadoInscricao(item);
          return (
            <Cartao style={styles.card} onPress={() => navigation.navigate(ROTAS.DETALHE_EVENTO, { id: item.id })}>
              {/* Só com imagem a sério; sem imagem não há bloco com ícone. */}
              {item.bannerUrl ? <BannerEvento uri={item.bannerUrl} tipo={item.tipo} style={styles.banner} /> : null}
              <View style={styles.corpo}>
                <Text style={tipografia.subtitle} numberOfLines={2}>{item.titulo}</Text>
                <View style={styles.linha}>
                  <Icone name="calendar" size={14} color={cores.textSecondary} />
                  <Text style={[tipografia.bodySmall, styles.linhaTexto]} numberOfLines={1}>{quandoEmLuanda(item.dataMs)}</Text>
                </View>
                <View style={styles.linha}>
                  <Icone name="map-pin" size={14} color={cores.textSecondary} />
                  <Text style={[tipografia.bodySmall, styles.linhaTexto]} numberOfLines={1}>{item.local}</Text>
                </View>
                <View style={styles.selos}>
                  <Selo label={ROTULO_TIPO[item.tipo] ?? 'Evento'} tone="neutral" />
                  <Selo label={formatarPreco(item.preco)} tone="primary" />
                  {item.cancelado ? <Selo label="Cancelado" tone="neutral" /> : <Selo label={vagasLivres(item) === 0 ? 'Cheio' : `${vagasLivres(item)} vagas`} tone="neutral" />}
                  {item.matangaNome ? <Selo label={item.matangaNome} tone="neutral" /> : null}
                  {estado ? <Selo label={item.presente ? 'Presente' : item.estadoInscricao === 'PENDENTE' ? (item.aguardaPagamento ? 'A pagar' : 'Pendente') : 'Inscrito'} tone="primary" /> : null}
                </View>
              </View>
            </Cartao>
          );
        }}
      />
    </View>
  );
}

const criarEstilos = (cores) => StyleSheet.create({
  flat: { flex: 1, width: '100%' },
  list: { paddingHorizontal: espacamento.lg, paddingBottom: espacamento.xxxl },
  filtros: { flexDirection: 'row', marginBottom: espacamento.md },
  nota: { color: cores.textMuted, textAlign: 'center', paddingVertical: espacamento.lg },
  card: { marginBottom: espacamento.md, padding: 0, overflow: 'hidden' },
  banner: { width: '100%', aspectRatio: 16 / 7, borderRadius: 0 },
  corpo: { padding: espacamento.md },
  linha: { flexDirection: 'row', alignItems: 'center', marginTop: espacamento.xs },
  linhaTexto: { color: cores.textSecondary, marginLeft: espacamento.xs, flex: 1 },
  selos: { flexDirection: 'row', flexWrap: 'wrap', gap: espacamento.xs, marginTop: espacamento.sm },
});
