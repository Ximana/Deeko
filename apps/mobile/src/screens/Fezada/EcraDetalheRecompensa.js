import React, { useMemo, useRef, useState } from 'react';
import { View, StyleSheet, Alert, ScrollView } from 'react-native';
import { Texto as Text, Cabecalho, Icone, LogoMarca, Botao, Selo, VistaFade, EstadoVazio } from '../../components';
import { useAutenticacao } from '../../context/ContextoAutenticacao';
import { espacamento, tipografia, raio } from '../../theme';
import { useTema } from '../../context/ContextoTema';
import { reporCatalogo, useFezada } from '../../utils/useCatalogo';
import { ROTAS } from '../../navigation/rotas';
import { descreverErro } from '../../services/firebase';
import { novoPedidoId, resgatarRecompensa } from '../../services/firebase/fezada';
import { resgatarDemo } from '../../utils/resgatesDemo';

/**
 * Detalhe de uma recompensa e RESGATE (Fase 10). Resgatar = pedido ao servidor (`resgatarRecompensa`): ele verifica
 * saldo e stock, debita o livro e devolve o código. Nunca se debita no telemóvel.
 * O `pedidoId` nasce no 1.º toque e mantém-se se o pedido falhar por rede: repetir não gasta duas vezes.
 */
export default function EcraDetalheRecompensa({ navigation, route }) {
  const { cores } = useTema();
  const styles = useMemo(() => criarEstilos(cores), [cores]);
  const { id } = route.params ?? {};
  const { recompensas, carregando, recarregar } = useFezada();
  const recompensa = recompensas.find(r => r.id === id) ?? null;
  const { utilizador, eDemo } = useAutenticacao();
  const [aResgatar, setAResgatar] = useState(false);
  const pedido = useRef(null); // { recompensaId, id }

  if (!recompensa) {
    return (
      <View style={{ flex: 1, backgroundColor: cores.background }}>
        <Cabecalho title="Recompensa" onBack={() => navigation.goBack()} />
        {carregando ? null : <EstadoVazio icon="gift" title="Recompensa indisponível" description="Esta recompensa esgotou, terminou ou já não está disponível." />}
      </View>
    );
  }
  const saldo = utilizador?.saldoPontos ?? 0;
  const temSaldo = saldo >= recompensa.pontosNecessarios;
  const poucas = recompensa.stock != null && recompensa.stock > 0 && recompensa.stock <= 5;

  const abrirResgate = resgate => navigation.replace(ROTAS.DETALHE_RESGATE, { id: resgate.id });

  const executar = async () => {
    setAResgatar(true);
    try {
      if (eDemo) {
        abrirResgate(resgatarDemo(recompensa, saldo));
        return;
      }
      if (pedido.current?.recompensaId !== recompensa.id) {pedido.current = { recompensaId: recompensa.id, id: novoPedidoId() };}
      const r = await resgatarRecompensa(recompensa.id, pedido.current.id);
      pedido.current = null; // resolvido: o próximo toque é um pedido novo
      reporCatalogo(); // o stock mudou
      abrirResgate(r.resgate);
    } catch (e) {
      // Erros do servidor (esgotada, saldo, limites) são definitivos: novo pedidoId. Falhas de rede mantêm-no.
      if (e?.code === 'app/servidor') {pedido.current = null;}
      Alert.alert('Não foi possível resgatar', e?.code === 'app/servidor' || eDemo ? e.message : descreverErro(e).mensagem);
      if (e?.code === 'app/servidor') {recarregar();}
    } finally {
      setAResgatar(false);
    }
  };

  const confirmar = () => Alert.alert(
    'Resgatar recompensa?',
    `Vais gastar ${recompensa.pontosNecessarios} pontos em "${recompensa.titulo}". Recebes um código para mostrar ao parceiro` +
    `${recompensa.validadeResgateDias ? ` (válido ${recompensa.validadeResgateDias} dias)` : ''}. Podes cancelar enquanto não o usares.`,
    [{ text: 'Agora não', style: 'cancel' }, { text: 'Resgatar', onPress: executar }],
  );

  return (
    <View style={{ flex: 1, backgroundColor: cores.background }}>
      <Cabecalho title="Recompensa" onBack={() => navigation.goBack()} />
      <ScrollView contentContainerStyle={styles.container}>
        <VistaFade style={styles.hero}>
          <LogoMarca marca={recompensa.marca ?? { nome: recompensa.parceiro }} size={88} style={styles.logo} />
          <Text style={[tipografia.h2, styles.title]}>{recompensa.titulo}</Text>
          <Selo label={recompensa.parceiro} tone="neutral" />

          <View style={styles.pointsPill}>
            <Icone name="award" size={16} color={cores.primaryDark} />
            <Text style={styles.pointsValue}>{recompensa.pontosNecessarios} pontos</Text>
          </View>

          {recompensa.descricao ? <Text style={[tipografia.body, styles.texto]}>{recompensa.descricao}</Text> : null}
          {recompensa.condicoes ? <Text style={[tipografia.bodySmall, styles.condicoes]}>Condições: {recompensa.condicoes}</Text> : null}
          {poucas ? <Text style={[tipografia.bodySmall, styles.alerta]}>{recompensa.stock === 1 ? 'Resta só 1 unidade!' : `Restam só ${recompensa.stock} unidades!`}</Text> : null}
          {recompensa.limitePorUtilizador ? (
            <Text style={[tipografia.caption, styles.saldoAviso]}>
              {recompensa.limitePorUtilizador === 1 ? 'Só podes resgatar uma vez.' : `Máximo ${recompensa.limitePorUtilizador} resgates por pessoa.`}
            </Text>
          ) : null}

          {!temSaldo ? (
            <Text style={[tipografia.bodySmall, styles.saldoAviso]}>
              {`Faltam ${recompensa.pontosNecessarios - saldo} pontos para conseguires resgatar.`}
            </Text>
          ) : null}

          <Botao
            title={!temSaldo ? 'Pontos insuficientes' : 'Resgatar agora'}
            disabled={!temSaldo}
            loading={aResgatar}
            onPress={confirmar}
            style={{ marginTop: espacamento.xl, alignSelf: 'stretch' }}
          />
          <Botao title="Os meus resgates" variant="ghost" onPress={() => navigation.navigate(ROTAS.MEUS_RESGATES)} style={{ marginTop: espacamento.sm }} />
        </VistaFade>
      </ScrollView>
    </View>
  );
}

const criarEstilos = (cores) => StyleSheet.create({
  container: { paddingHorizontal: espacamento.lg, paddingTop: espacamento.md, paddingBottom: espacamento.xxxl },
  hero: { alignItems: 'center' },
  logo: { marginBottom: espacamento.lg },
  title: { textAlign: 'center', marginBottom: espacamento.sm },
  pointsPill: {
    flexDirection: 'row', alignItems: 'center', backgroundColor: cores.primarySoft,
    paddingHorizontal: espacamento.lg, paddingVertical: espacamento.sm, borderRadius: raio.full, marginTop: espacamento.xl,
  },
  pointsValue: { ...tipografia.h3, color: cores.primaryDark, marginLeft: espacamento.sm },
  texto: { color: cores.textSecondary, textAlign: 'center', marginTop: espacamento.lg },
  condicoes: { color: cores.textSecondary, textAlign: 'center', marginTop: espacamento.md },
  alerta: { color: cores.error, marginTop: espacamento.md, textAlign: 'center' },
  saldoAviso: { color: cores.textSecondary, marginTop: espacamento.md, textAlign: 'center' },
});
