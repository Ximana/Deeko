import React, { useCallback, useMemo, useState } from 'react';
import { View, FlatList, StyleSheet, RefreshControl, Alert, Pressable } from 'react-native';
import { Texto as Text, Cabecalho, Avatar, ItemLista, Botao, EstadoVazio, RodapeLista } from '../../components';
import { espacamento, tipografia, raio } from '../../theme';
import { useTema } from '../../context/ContextoTema';
import { useAutenticacao } from '../../context/ContextoAutenticacao';
import { ROTAS } from '../../navigation/rotas';
import { pedidosAmizade as pedidosDemo } from '../../utils/dadosSimulados';
import useAtualizacao from '../../utils/useAtualizacao';
import useListaPaginada from '../../utils/useListaPaginada';
import { aceitarPedidoAmizade, recusarPedidoAmizade, cancelarPedidoAmizade, listarPedidosRecebidos, listarPedidosEnviados } from '../../services/firebase/social';
import { mensagemDoErro } from '../../utils/social';

const ABAS = [{ chave: 'recebidos', rotulo: 'Recebidos' }, { chave: 'enviados', rotulo: 'Enviados' }];

/**
 * Pedidos de amizade (Fase 7): os que recebeste (aceitar/recusar) e os que enviaste (cancelar). Aceitar,
 * recusar e cancelar passam por Functions: o servidor cria os DOIS documentos de amizade numa transacção.
 */
export default function EcraPedidosAmizade({ navigation }) {
  const { cores } = useTema();
  const styles = useMemo(() => criarEstilos(cores), [cores]);
  const { utilizador, eDemo } = useAutenticacao();
  const uid = utilizador?.id;
  const [aba, setAba] = useState('recebidos');
  const [aTratar, setATratar] = useState(null);
  const [demo, setDemo] = useState(pedidosDemo);
  const [demoActualizar, aoActualizarDemo] = useAtualizacao();

  const recebidos = useListaPaginada(async () => ({ itens: await listarPedidosRecebidos(uid), cursor: null, fim: true }), [uid], !eDemo && !!uid);
  const enviados = useListaPaginada(async () => ({ itens: await listarPedidosEnviados(uid), cursor: null, fim: true }), [uid], !eDemo && !!uid);
  const lista = aba === 'recebidos' ? recebidos : enviados;

  const tratar = useCallback(async (item, accao) => {
    setATratar(item.id);
    try {
      if (accao === 'ACEITAR') await aceitarPedidoAmizade(item.de);
      else if (accao === 'RECUSAR') await recusarPedidoAmizade(item.de);
      else await cancelarPedidoAmizade(item.para);
      (aba === 'recebidos' ? recebidos : enviados).alterar(a => a.filter(p => p.id !== item.id));
    } catch (erro) {
      Alert.alert('Não foi possível concluir', mensagemDoErro(erro));
      (aba === 'recebidos' ? recebidos : enviados).recarregar({ silencioso: true });
    } finally {
      setATratar(null);
    }
  }, [aba, recebidos, enviados]);

  const itens = eDemo ? demo.map(p => ({ id: p.id, nome: p.utilizador.nome, avatarUrl: p.utilizador.avatarUrl })) : lista.itens.map(p => ({
    ...p,
    nome: aba === 'recebidos' ? p.deNome : p.perfil?.nome ?? 'Atleta',
    avatarUrl: aba === 'recebidos' ? p.deAvatarUrl : p.perfil?.avatarUrl ?? null,
    uidOutro: aba === 'recebidos' ? p.de : p.para,
  }));

  return (
    <View style={{ flex: 1, backgroundColor: cores.background }}>
      <Cabecalho
        title="Pedidos de amizade"
        subtitle={aba === 'recebidos' && itens.length ? `${itens.length} por responder` : undefined}
        onBack={() => navigation.goBack()}
      />
      {eDemo ? null : (
        <View style={styles.abas}>
          {ABAS.map(a => (
            <Pressable key={a.chave} onPress={() => setAba(a.chave)} style={[styles.aba, aba === a.chave && { backgroundColor: cores.primary }]} accessibilityRole="button" accessibilityState={{ selected: aba === a.chave }}>
              <Text style={[tipografia.caption, { color: aba === a.chave ? cores.textOnPrimary : cores.primaryText }]}>{a.rotulo}</Text>
            </Pressable>
          ))}
        </View>
      )}
      <FlatList
        data={itens}
        keyExtractor={i => i.id}
        contentContainerStyle={styles.list}
        refreshControl={
          <RefreshControl
            refreshing={eDemo ? demoActualizar : lista.aActualizar}
            onRefresh={eDemo ? aoActualizarDemo : () => lista.recarregar({ silencioso: true })}
            tintColor={cores.primaryText}
            colors={[cores.primaryText]}
          />
        }
        ListEmptyComponent={
          lista.aCarregar && !eDemo ? null : (
            <EstadoVazio
              icon="user-check"
              title={lista.erro ? 'Não foi possível carregar' : aba === 'recebidos' ? 'Sem pedidos pendentes' : 'Sem pedidos enviados'}
              description={lista.erro ?? (aba === 'recebidos' ? 'Já respondeste a todos os pedidos.' : 'Os pedidos que enviares aparecem aqui até serem respondidos.')}
            />
          )
        }
        ListFooterComponent={eDemo ? null : <RodapeLista aCarregar={lista.aCarregar} erro={itens.length ? lista.erro : null} onRepetir={lista.recarregar} />}
        renderItem={({ item }) => (
          <ItemLista
            left={<Avatar nome={item.nome} uri={item.avatarUrl} />}
            title={item.nome}
            onPress={eDemo ? undefined : () => navigation.navigate(ROTAS.PERFIL_UTILIZADOR, { id: item.uidOutro })}
            right={
              eDemo ? (
                <View style={styles.actions}>
                  <Botao title="Aceitar" size="sm" fullWidth={false} onPress={() => setDemo(a => a.filter(p => p.id !== item.id))} style={{ marginRight: espacamento.sm }} />
                  <Botao title="Recusar" size="sm" fullWidth={false} variant="ghost" onPress={() => setDemo(a => a.filter(p => p.id !== item.id))} />
                </View>
              ) : aba === 'recebidos' ? (
                <View style={styles.actions}>
                  <Botao title="Aceitar" size="sm" fullWidth={false} loading={aTratar === item.id} onPress={() => tratar(item, 'ACEITAR')} style={{ marginRight: espacamento.sm }} />
                  <Botao title="Recusar" size="sm" fullWidth={false} variant="ghost" disabled={aTratar === item.id} onPress={() => tratar(item, 'RECUSAR')} />
                </View>
              ) : (
                <Botao title="Cancelar" size="sm" fullWidth={false} variant="ghost" loading={aTratar === item.id} onPress={() => tratar(item, 'CANCELAR')} />
              )
            }
          />
        )}
      />
    </View>
  );
}

const criarEstilos = (cores) => StyleSheet.create({
  list: { paddingHorizontal: espacamento.lg, paddingBottom: espacamento.xxxl, flexGrow: 1 },
  actions: { flexDirection: 'row' },
  abas: { flexDirection: 'row', columnGap: espacamento.sm, paddingHorizontal: espacamento.lg, paddingVertical: espacamento.sm },
  aba: { borderWidth: 1.5, borderColor: cores.primaryText, borderRadius: raio.full, paddingHorizontal: espacamento.lg, paddingVertical: 4 },
});
