import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { View, FlatList, StyleSheet } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import {
  Cabecalho, Cartao, Texto as Text, Selo, BotaoIcone, EstadoVazio, BannerEvento, Botao, Chip, CampoPesquisa, CampoTexto,
} from '../../components';
import { espacamento, tipografia, raio } from '../../theme';
import { useTema } from '../../context/ContextoTema';
import { useAutenticacao } from '../../context/ContextoAutenticacao';
import { ROTAS } from '../../navigation/rotas';
import useListaPaginada from '../../utils/useListaPaginada';
import { ROTULO_TIPO } from '../../utils/clubes';
import { rotuloKamonesDe, ROTULO_PAPEL } from '../../utils/comunidade';
import {
  aceitarConvite, entrarNaMatangaPorCodigo, listarMatangas, listarMeusConvites, listarMinhasMatangas, recusarConvite,
} from '../../services/firebase';
import { useAccao } from './componentesComunidade';

const ABAS = [{ chave: 'DESCOBRIR', label: 'Descobrir' }, { chave: 'MINHAS', label: 'As minhas' }];

/**
 * Matanga (conta real): "Descobrir" (paginado, com pesquisa por nome), "As minhas" (onde sou Kamone), convites por
 * aceitar e entrada com código. Entrar/sair é feito no detalhe (Function: contadores certos e sem corridas).
 */
export default function EcraListaClubesReal({ navigation }) {
  const { cores } = useTema();
  const styles = useMemo(() => criarEstilos(cores), [cores]);
  const { utilizador } = useAutenticacao();
  const uid = utilizador?.id;
  const { aTrabalhar, executar } = useAccao();

  const [aba, setAba] = useState('DESCOBRIR');
  const [pesquisa, setPesquisa] = useState('');
  const [termo, setTermo] = useState('');
  const [codigo, setCodigo] = useState('');
  const [minhas, setMinhas] = useState({ lista: [], convites: [], carregado: false, erro: null });

  useEffect(() => {
    const t = setTimeout(() => setTermo(pesquisa.trim()), 400);
    return () => clearTimeout(t);
  }, [pesquisa]);

  const carregarMinhas = useCallback(async () => {
    try {
      const [lista, convites] = await Promise.all([listarMinhasMatangas(uid), listarMeusConvites(uid)]);
      setMinhas({ lista, convites, carregado: true, erro: null });
    } catch {
      setMinhas(m => ({ ...m, carregado: true, erro: 'Não foi possível carregar as tuas Matangas.' }));
    }
  }, [uid]);

  const papelDe = useMemo(() => new Map(minhas.lista.map(m => [m.id, m.papel])), [minhas.lista]);
  const descobrir = useListaPaginada(({ cursor }) => listarMatangas(uid, { cursor, termo, meus: papelDe }), [uid, termo], aba === 'DESCOBRIR');

  // Ao voltar ao ecrã (entrar/sair no detalhe) as duas listas actualizam-se.
  useFocusEffect(useCallback(() => {
    carregarMinhas();
    descobrir.recarregar({ silencioso: true });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [carregarMinhas]));

  const aberto = id => navigation.navigate(ROTAS.DETALHE_CLUBE, { id });
  const responder = (m, aceitar) => executar(
    () => (aceitar ? aceitarConvite(m.id) : recusarConvite(m.id)),
    { erro: aceitar ? 'Não foi possível aceitar o convite' : 'Não foi possível recusar', aoConcluir: async () => { await carregarMinhas(); if (aceitar) aberto(m.id); } },
  );
  const entrarComCodigo = () => executar(() => entrarNaMatangaPorCodigo(codigo), {
    erro: 'Não foi possível entrar', aoConcluir: r => { setCodigo(''); carregarMinhas(); aberto(r.matangaId); },
  });

  const itens = aba === 'MINHAS' ? minhas.lista : descobrir.itens;

  const cabecalho = (
    <View>
      {minhas.convites.length ? (
        <View style={styles.bloco}>
          <Text style={[tipografia.subtitle, styles.tituloBloco]}>Convites ({minhas.convites.length})</Text>
          {minhas.convites.map(m => (
            <Cartao key={m.id} style={styles.convite}>
              <Text style={tipografia.subtitle} numberOfLines={1}>{m.nome}</Text>
              <Text style={[tipografia.caption, { color: cores.textSecondary }]}>
                {m.conviteDe ? `${m.conviteDe} convidou-te` : 'Foste convidado'} · {rotuloKamonesDe(m.membros)}
              </Text>
              <View style={styles.botoesLinha}>
                <Botao title="Aceitar" onPress={() => responder(m, true)} disabled={aTrabalhar} style={styles.botaoMeio} />
                <Botao title="Recusar" variant="secondary" onPress={() => responder(m, false)} disabled={aTrabalhar} style={styles.botaoMeio} />
              </View>
            </Cartao>
          ))}
        </View>
      ) : null}

      <View style={styles.codigoLinha}>
        <View style={{ flex: 1 }}>
          <CampoTexto label="Tenho um código" icon="key" value={codigo} onChangeText={setCodigo} placeholder="MAT-7QK2XD" autoCapitalize="characters" maxLength={12} />
        </View>
        <Botao title="Entrar" onPress={entrarComCodigo} disabled={aTrabalhar || codigo.trim().length < 6} style={styles.botaoCodigo} />
      </View>

      <View style={styles.filtros}>
        {ABAS.map(a => <Chip key={a.chave} label={a.label} activo={aba === a.chave} onPress={() => setAba(a.chave)} />)}
      </View>
      {aba === 'DESCOBRIR' ? <CampoPesquisa value={pesquisa} onChangeText={setPesquisa} placeholder="Procurar Matanga pelo nome" style={{ marginBottom: espacamento.sm }} /> : null}
    </View>
  );

  const erro = aba === 'MINHAS' ? minhas.erro : descobrir.erro;

  return (
    <View style={{ flex: 1, backgroundColor: cores.background }}>
      <Cabecalho
        title="Matanga"
        subtitle="Treina em grupo com os teus Kamones"
        onBack={() => navigation.goBack()}
        right={<BotaoIcone name="plus" onPress={() => navigation.navigate(ROTAS.CRIAR_CLUBE)} accessibilityLabel="Criar Matanga" />}
      />
      <FlatList
        data={itens}
        style={styles.flat}
        keyExtractor={i => i.id}
        contentContainerStyle={styles.list}
        keyboardShouldPersistTaps="handled"
        ListHeaderComponent={cabecalho}
        onRefresh={() => { carregarMinhas(); descobrir.recarregar({ silencioso: true }); }}
        refreshing={descobrir.aActualizar}
        onEndReached={aba === 'DESCOBRIR' ? descobrir.maisAdiante : undefined}
        onEndReachedThreshold={0.4}
        ListEmptyComponent={
          erro ? <EstadoVazio icon="wifi-off" title="Sem ligação" description={erro} />
            : (aba === 'MINHAS' ? !minhas.carregado : descobrir.aCarregar) ? <Text style={[tipografia.bodySmall, styles.nota]}>A carregar…</Text>
              : aba === 'MINHAS'
                ? <EstadoVazio icon="users" title="Ainda não estás em nenhuma Matanga" description="Descobre uma aberta, usa um código ou cria a tua." />
                : <EstadoVazio icon="users" title={termo ? 'Nada com esse nome' : 'Ainda sem Matangas'} description={termo ? 'Experimenta outro nome.' : 'Cria a primeira e convida os teus Kamones.'} />
        }
        renderItem={({ item }) => (
          <Cartao style={styles.card} onPress={() => aberto(item.id)}>
            <View style={styles.cardHeader}>
              <BannerEvento uri={item.capaUri} tipo={item.tipo} tamanhoIcone={18} style={styles.iconWrap} />
              <View style={styles.cardTextos}>
                <Text style={tipografia.subtitle} numberOfLines={1}>{item.nome}</Text>
                <Text style={[tipografia.bodySmall, { color: cores.textSecondary }]} numberOfLines={1}>
                  {[ROTULO_TIPO[item.tipo], item.local].filter(Boolean).join(' · ')}
                </Text>
              </View>
            </View>
            <View style={styles.footer}>
              <Text style={[tipografia.caption, styles.rodapeTexto]} numberOfLines={1}>
                {rotuloKamonesDe(item.membros)} · {item.privada ? 'Só por convite' : 'Aberta'}
              </Text>
              <View style={styles.selos}>
                {item.emRevisao ? <Selo label="Em revisão" tone="neutral" /> : null}
                {item.aMembro ? <Selo label={ROTULO_PAPEL[item.papel] ?? 'Kamone'} tone="primary" /> : null}
              </View>
            </View>
          </Cartao>
        )}
      />
    </View>
  );
}

const criarEstilos = (cores) => StyleSheet.create({
  flat: { flex: 1, width: '100%' },
  list: { paddingHorizontal: espacamento.lg, paddingBottom: espacamento.xxxl },
  bloco: { marginBottom: espacamento.md },
  tituloBloco: { marginBottom: espacamento.sm },
  convite: { marginBottom: espacamento.sm, backgroundColor: cores.primarySoft },
  botoesLinha: { flexDirection: 'row', gap: espacamento.sm, marginTop: espacamento.sm },
  botaoMeio: { flex: 1 },
  codigoLinha: { flexDirection: 'row', alignItems: 'flex-end', gap: espacamento.sm, marginBottom: espacamento.sm },
  botaoCodigo: { marginBottom: espacamento.sm, minWidth: 90 },
  filtros: { flexDirection: 'row', marginBottom: espacamento.sm },
  nota: { color: cores.textMuted, textAlign: 'center', paddingVertical: espacamento.lg },
  card: { marginBottom: espacamento.md, alignSelf: 'stretch', overflow: 'hidden' },
  cardHeader: { flexDirection: 'row', alignItems: 'center' },
  cardTextos: { flex: 1, minWidth: 0, marginLeft: espacamento.md },
  iconWrap: { width: 48, height: 48, borderRadius: raio.md, flexShrink: 0 },
  footer: {
    flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center',
    columnGap: espacamento.sm, rowGap: espacamento.xs, marginTop: espacamento.sm,
  },
  rodapeTexto: { color: cores.textSecondary, flexShrink: 1, minWidth: 0 },
  selos: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: espacamento.xs, flexShrink: 1 },
});
