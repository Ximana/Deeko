import React, { useMemo } from 'react';
import { View, FlatList, StyleSheet, RefreshControl } from 'react-native';
import { Cabecalho, Avatar, ItemLista, Selo, EstadoVazio, RodapeLista } from '../../components';
import { espacamento } from '../../theme';
import { useTema } from '../../context/ContextoTema';
import { useAutenticacao } from '../../context/ContextoAutenticacao';
import { ROTAS } from '../../navigation/rotas';
import useListaPaginada from '../../utils/useListaPaginada';
import { listarSeguidores } from '../../services/firebase/social';
import { LIMITES_SOCIAL } from '../../utils/social';
import { obterNivel } from '../../utils/niveis';

/**
 * Lista de seguidores (`modo: 'SEGUIDORES'`, por omissão) ou de pessoas que sigo (`modo: 'A_SEGUIR'`).
 * Só existe no PRÓPRIO perfil: as regras do Firestore só deixam ler as relações em que participas.
 * Páginas de 30; cada linha abre o perfil da pessoa.
 */
export default function EcraListaSeguidores({ navigation, route }) {
  const { cores } = useTema();
  const styles = useMemo(() => criarEstilos(), []);
  const { utilizador, eDemo } = useAutenticacao();
  const uid = utilizador?.id;
  const modo = route?.params?.modo === 'A_SEGUIR' ? 'A_SEGUIR' : 'SEGUIDORES';
  const titulo = modo === 'A_SEGUIR' ? 'A seguir' : 'Seguidores';
  const lista = useListaPaginada(
    ({ cursor }) => listarSeguidores(uid, { modo, cursor, tamanho: LIMITES_SOCIAL.TAMANHO_PAGINA_AMIGOS }),
    [uid, modo],
    !eDemo && !!uid,
  );

  const itens = lista.itens.map(p => ({
    id: p.id,
    nome: p.nome,
    avatarUrl: p.avatarUrl,
    apoio: p.cidade ?? `${p.estatisticas.kmTotais.toLocaleString('pt-PT')} km`,
    nivel: obterNivel(p.estatisticas.kmTotais).nome,
  }));

  return (
    <View style={{ flex: 1, backgroundColor: cores.background }}>
      <Cabecalho title={titulo} onBack={() => navigation.goBack()} />
      <FlatList
        data={itens}
        keyExtractor={i => i.id}
        contentContainerStyle={styles.list}
        onEndReachedThreshold={0.4}
        onEndReached={() => { if (!eDemo) lista.maisAdiante(); }}
        refreshControl={
          <RefreshControl refreshing={lista.aActualizar} onRefresh={() => lista.recarregar({ silencioso: true })} tintColor={cores.primaryText} colors={[cores.primaryText]} />
        }
        ListEmptyComponent={
          lista.aCarregar ? null : (
            <EstadoVazio
              icon="users"
              title={lista.erro ? 'Não foi possível carregar' : modo === 'A_SEGUIR' ? 'Ainda não segues ninguém' : 'Ainda sem seguidores'}
              description={lista.erro ?? (modo === 'A_SEGUIR' ? 'Segue pessoas de perfil público para veres o progresso delas.' : 'Quando alguém te seguir, aparece aqui.')}
            />
          )
        }
        ListFooterComponent={<RodapeLista aCarregar={lista.aCarregar && lista.itens.length > 0} erro={lista.itens.length ? lista.erro : null} onRepetir={lista.maisAdiante} />}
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
