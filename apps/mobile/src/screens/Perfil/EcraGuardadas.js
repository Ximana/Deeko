import React, { useEffect, useMemo, useState } from 'react';
import { View, FlatList, StyleSheet, RefreshControl } from 'react-native';
import { Cabecalho, CartaoPublicacao, EstadoVazio, RodapeLista } from '../../components';
import { espacamento } from '../../theme';
import { useTema } from '../../context/ContextoTema';
import { useAutenticacao } from '../../context/ContextoAutenticacao';
import { usePublicacoes, usePropsPublicacao } from '../../context/ContextoPublicacoes';
import useListaPaginada from '../../utils/useListaPaginada';
import { listarGuardadas } from '../../services/firebase/social';

/** Publicações guardadas (Fase 7): `utilizadores/{uid}/guardadas`, em páginas. */
export default function EcraGuardadas({ navigation }) {
  const { cores } = useTema();
  const styles = useMemo(() => criarEstilos(), []);
  const { utilizador } = useAutenticacao();
  const { guardadas, obterPublicacao, registarItens } = usePublicacoes();
  const [registadas, setRegistadas] = useState(false);
  const propsDe = usePropsPublicacao(navigation);
  const lista = useListaPaginada(({ cursor }) => listarGuardadas(utilizador.id, { cursor }), [utilizador?.id], !!utilizador?.id);

  // As publicações lidas entram na cache do contexto (estado de kule/guardada incluído).
  useEffect(() => {
    registarItens(lista.itens);
    setRegistadas(true);
  }, [lista.itens, registarItens]);

  // Uma publicação que deixaste de guardar (aqui ou no feed) sai da lista; a versão da cache (contadores
  // actuais) substitui a que veio da leitura.
  const visiveis = lista.itens
    .map(i => obterPublicacao(i.publicacao.id) ?? i.publicacao)
    .filter(p => !registadas || guardadas.has(p.id));

  return (
    <View style={{ flex: 1, backgroundColor: cores.background }}>
      <Cabecalho title="Publicações guardadas" onBack={() => navigation.goBack()} />
      <FlatList
        data={visiveis}
        keyExtractor={p => p.id}
        contentContainerStyle={styles.list}
        onEndReachedThreshold={0.4}
        onEndReached={lista.maisAdiante}
        refreshControl={<RefreshControl refreshing={lista.aActualizar} onRefresh={() => lista.recarregar({ silencioso: true })} tintColor={cores.primaryText} colors={[cores.primaryText]} />}
        ListEmptyComponent={
          lista.aCarregar ? null : (
            <EstadoVazio icon="bookmark" title={lista.erro ? 'Não foi possível carregar' : 'Nada guardado'} description={lista.erro ?? 'Guarda publicações nos três pontos de cada uma para as encontrares aqui.'} />
          )
        }
        ListFooterComponent={<RodapeLista aCarregar={lista.aCarregar && lista.itens.length > 0} erro={lista.itens.length ? lista.erro : null} onRepetir={lista.maisAdiante} />}
        renderItem={({ item }) => <CartaoPublicacao {...propsDe(item)} />}
      />
    </View>
  );
}

const criarEstilos = () => StyleSheet.create({ list: { paddingBottom: espacamento.xxxl, flexGrow: 1 } });
