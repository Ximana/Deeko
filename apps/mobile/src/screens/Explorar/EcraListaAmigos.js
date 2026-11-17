import React, { useEffect, useMemo, useState } from 'react';
import { View, FlatList, StyleSheet, RefreshControl } from 'react-native';
import { Cabecalho, Avatar, ItemLista, Selo, EstadoVazio, BotaoIcone, RodapeLista, Botao } from '../../components';
import { espacamento } from '../../theme';
import { useTema } from '../../context/ContextoTema';
import { useAutenticacao } from '../../context/ContextoAutenticacao';
import { ROTAS } from '../../navigation/rotas';
import { amigos as amigosDemo } from '../../utils/dadosSimulados';
import useAtualizacao from '../../utils/useAtualizacao';
import useListaPaginada from '../../utils/useListaPaginada';
import { listarAmigos, obterPerfilPublico } from '../../services/firebase/social';
import { LIMITES_SOCIAL } from '../../utils/social';
import { obterNivel } from '../../utils/niveis';

/**
 * Amigos (Fase 7). Conta real: páginas de 30 vindas de `amizades` (documentos simétricos criados pelo
 * servidor) + o perfil público de cada um. Convidado: dados de exemplo.
 */
export default function EcraListaAmigos({ navigation }) {
  const { cores } = useTema();
  const styles = useMemo(() => criarEstilos(cores), [cores]);
  const { utilizador, eDemo } = useAutenticacao();
  const uid = utilizador?.id;
  const lista = useListaPaginada(({ cursor }) => listarAmigos(uid, { cursor, tamanho: LIMITES_SOCIAL.TAMANHO_PAGINA_AMIGOS }), [uid], !eDemo && !!uid);
  const [demoActualizar, aoActualizarDemo] = useAtualizacao();

  const itens = eDemo
    ? amigosDemo.map(a => ({ id: a.id, nome: a.nome, avatarUrl: a.avatarUrl, apoio: `${a.mutuos} amigos em comum`, nivel: `Nível ${a.nivel}` }))
    : lista.itens.map(p => ({ id: p.id, nome: p.nome, avatarUrl: p.avatarUrl, apoio: p.cidade ?? `${p.estatisticas.kmTotais.toLocaleString('pt-PT')} km`, nivel: obterNivel(p.estatisticas.kmTotais).nome }));

  // O contador vem do perfil público (mantido pelo servidor).
  const [totalReal, setTotalReal] = useState(null);
  useEffect(() => {
    if (!eDemo && uid) obterPerfilPublico(uid).then(p => setTotalReal(p?.numAmigos ?? null)).catch(() => {});
  }, [eDemo, uid]);
  const total = eDemo ? amigosDemo.length : totalReal;

  return (
    <View style={{ flex: 1, backgroundColor: cores.background }}>
      <Cabecalho
        title="Amigos"
        subtitle={total != null ? `${total} amigos` : undefined}
        onBack={() => navigation.goBack()}
        right={
          eDemo ? null : (
            <View style={{ flexDirection: 'row', columnGap: espacamento.sm }}>
              <BotaoIcone name="user-check" onPress={() => navigation.navigate(ROTAS.PEDIDOS_AMIZADE)} accessibilityLabel="Pedidos de amizade" />
              <BotaoIcone name="user-plus" onPress={() => navigation.navigate(ROTAS.ENCONTRAR_PESSOAS)} accessibilityLabel="Encontrar pessoas" />
            </View>
          )
        }
      />
      <FlatList
        data={itens}
        keyExtractor={i => i.id}
        contentContainerStyle={styles.list}
        onEndReachedThreshold={0.4}
        onEndReached={() => { if (!eDemo) lista.maisAdiante(); }}
        refreshControl={
          <RefreshControl
            refreshing={eDemo ? demoActualizar : lista.aActualizar}
            onRefresh={eDemo ? aoActualizarDemo : () => lista.recarregar({ silencioso: true })}
            tintColor={cores.primaryText}
            colors={[cores.primaryText]}
          />
        }
        ListEmptyComponent={
          lista.aCarregar ? null : (
            <EstadoVazio
              icon="users"
              title={lista.erro ? 'Não foi possível carregar' : 'Ainda sem amigos'}
              description={lista.erro ?? 'Procura pessoas pelo nome e envia-lhes um pedido de amizade.'}
              action={eDemo ? null : <Botao title={lista.erro ? 'Tentar novamente' : 'Encontrar pessoas'} fullWidth={false} onPress={lista.erro ? lista.recarregar : () => navigation.navigate(ROTAS.ENCONTRAR_PESSOAS)} />}
            />
          )
        }
        ListFooterComponent={eDemo ? null : <RodapeLista aCarregar={lista.aCarregar && lista.itens.length > 0} erro={lista.itens.length ? lista.erro : null} onRepetir={lista.maisAdiante} />}
        renderItem={({ item }) => (
          <ItemLista
            left={<Avatar nome={item.nome} uri={item.avatarUrl} />}
            title={item.nome}
            subtitle={item.apoio}
            right={<Selo label={item.nivel} tone="neutral" />}
            onPress={() => navigation.navigate(ROTAS.PERFIL_UTILIZADOR, { id: item.id })}
          />
        )}
      />
    </View>
  );
}

const criarEstilos = () => StyleSheet.create({
  list: { paddingHorizontal: espacamento.lg, paddingBottom: espacamento.xxxl, flexGrow: 1 },
});
