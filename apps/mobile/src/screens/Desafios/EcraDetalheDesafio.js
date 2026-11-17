import React, { useEffect, useMemo, useRef, useState } from 'react';
import { View, StyleSheet, ScrollView, Alert, RefreshControl } from 'react-native';
import { Texto as Text, Cabecalho, Cartao, BarraProgresso, Botao, Icone, Selo, VistaFade, EstadoVazio } from '../../components';
import { espacamento, tipografia } from '../../theme';
import { useTema } from '../../context/ContextoTema';
import { useAutenticacao } from '../../context/ContextoAutenticacao';
import { useDesafios } from '../../utils/useCatalogo';
import { formatarValor, fraccao, pontosDoDesafio, regrasDoDesafio, rotuloPrazo } from '../../utils/desafios';
import { regrasPontuacaoActuais, carregarRegrasPontuacao } from '../../services/firebase/pontos';
import { participarNoDesafio, sincronizarDesafio } from '../../services/firebase/desafios';
import { descreverErro } from '../../services/firebase/erros';
import useAtualizacao from '../../utils/useAtualizacao';

export default function EcraDetalheDesafio({ navigation, route }) {
  const { cores } = useTema();
  const styles = useMemo(() => criarEstilos(cores), [cores]);
  const { id } = route.params ?? {};
  const { eDemo } = useAutenticacao();
  const { desafios, carregando, recarregar } = useDesafios();
  const desafio = desafios.find(d => d.id === id) ?? null;
  const [inscritoDemo, setInscritoDemo] = useState(false);
  const [aParticipar, setAParticipar] = useState(false);
  const [regras, setRegras] = useState(regrasPontuacaoActuais());
  const sincronizado = useRef(null);

  useEffect(() => { carregarRegras(); }, []);
  async function carregarRegras() {
    setRegras(await carregarRegrasPontuacao());
  }

  // Ao abrir um desafio em que participo: o servidor recupera o que faltar e, nos desafios de
  // equipa, credita o bónus se a meta da equipa já foi atingida. (Uma vez por desafio e por sessão.)
  useEffect(() => {
    if (eDemo || !desafio?.aInscrito || desafio.concluido || sincronizado.current === desafio.id) return;
    sincronizado.current = desafio.id;
    sincronizarDesafio(desafio.id).catch(() => {}); // secundário: o progresso mostrado é sempre o do servidor
  }, [eDemo, desafio?.id, desafio?.aInscrito, desafio?.concluido]);

  const [refreshing, onRefresh] = useAtualizacao(async () => {
    await recarregar();
    if (!eDemo && desafio?.aInscrito) sincronizarDesafio(desafio.id).catch(() => {});
  });

  if (!desafio) {
    return (
      <View style={{ flex: 1, backgroundColor: cores.background }}>
        <Cabecalho title="Desafio" onBack={() => navigation.goBack()} />
        {carregando ? null : <EstadoVazio icon="award" title="Desafio indisponível" description="Este desafio já terminou ou foi retirado." />}
      </View>
    );
  }

  const jaInscrito = desafio.aInscrito || (eDemo && inscritoDemo);
  const progresso = desafio.concluido ? 1 : fraccao(desafio);
  const equipa = desafio.ambito === 'EQUIPA';
  const pontos = pontosDoDesafio(desafio, regras);

  const participar = async () => {
    if (eDemo) { setInscritoDemo(true); return; }
    setAParticipar(true);
    try {
      await participarNoDesafio(desafio.id); // a participação chega pelo servidor, em tempo real
    } catch (erro) {
      Alert.alert('Não foi possível participar', descreverErro(erro).mensagem);
    } finally {
      setAParticipar(false);
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: cores.background }}>
      <Cabecalho title="Desafio" onBack={() => navigation.goBack()} />
      <ScrollView
        contentContainerStyle={styles.container}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={cores.primaryText} colors={[cores.primaryText]} />}>
        <VistaFade style={styles.hero}>
          <Text style={[tipografia.h2, styles.title]}>{desafio.titulo}</Text>
          {desafio.descricao ? <Text style={[tipografia.bodySmall, styles.descricao]}>{desafio.descricao}</Text> : null}
          <View style={styles.badgesRow}>
            <Selo label={equipa ? 'Equipa' : 'Individual'} tone="neutral" />
            <Text style={[tipografia.bodySmall, styles.participantes]}>
              {desafio.participantes} {desafio.participantes === 1 ? 'participante' : 'participantes'}
            </Text>
          </View>
        </VistaFade>

        <VistaFade delay={100}>
          <Cartao style={styles.progressCard}>
            <BarraProgresso progress={progresso} height={10} />
            <View style={styles.progressLabels}>
              <Text style={tipografia.subtitle}>
                {formatarValor(desafio.progresso, desafio.unidade)} / {formatarValor(desafio.meta, desafio.unidade)} {desafio.unidade}
              </Text>
              <Text style={[tipografia.bodySmall, { color: cores.textSecondary }]}>{Math.round(progresso * 100)}%</Text>
            </View>
            {equipa && jaInscrito ? (
              <Text style={[tipografia.caption, styles.contribuicao]}>
                A tua contribuição: {formatarValor(desafio.contribuicao, desafio.unidade)} {desafio.unidade}
              </Text>
            ) : null}
            {jaInscrito && !desafio.concluido && desafio.numActividades > 0 ? (
              <Text style={[tipografia.caption, styles.contribuicao]}>
                {desafio.numActividades} {desafio.numActividades === 1 ? 'actividade contou' : 'actividades contaram'}
              </Text>
            ) : null}
          </Cartao>

          {desafio.concluido ? (
            <Cartao style={styles.concluido}>
              <Icone name="check-circle" size={20} color={cores.primaryText} />
              <Text style={[tipografia.subtitle, { marginLeft: espacamento.sm, flex: 1 }]}>
                {desafio.pontosCreditados ? `Desafio concluído! Ganhaste ${desafio.pontosCreditados} pontos.` : 'Desafio concluído!'}
              </Text>
            </Cartao>
          ) : null}

          <View style={styles.infoRow}>
            <Icone name="clock" size={16} color={cores.textSecondary} />
            <Text style={[tipografia.bodySmall, styles.infoText]}>{rotuloPrazo(desafio)}</Text>
          </View>
          <View style={styles.infoRow}>
            <Icone name="award" size={16} color={cores.textSecondary} />
            <Text style={[tipografia.bodySmall, styles.infoText]}>
              {pontos > 0 ? `Ao completares a meta ganhas ${pontos} pontos (uma só vez).` : 'Completa a meta antes do fim do desafio.'}
            </Text>
          </View>
          {regrasDoDesafio(desafio).map(linha => (
            <View key={linha} style={styles.infoRow}>
              <Icone name="info" size={16} color={cores.textSecondary} />
              <Text style={[tipografia.bodySmall, styles.infoText]}>{linha}</Text>
            </View>
          ))}

          <Botao
            title={desafio.concluido ? 'Desafio concluído' : jaInscrito ? 'Já estás a participar' : aParticipar ? 'A entrar…' : 'Participar no desafio'}
            disabled={jaInscrito || aParticipar}
            loading={aParticipar}
            onPress={participar}
            style={{ marginTop: espacamento.xl }}
          />
        </VistaFade>
      </ScrollView>
    </View>
  );
}

const criarEstilos = (cores) => StyleSheet.create({
  container: { paddingHorizontal: espacamento.lg, paddingTop: espacamento.lg, paddingBottom: espacamento.xxxl },
  hero: { alignItems: 'center', marginBottom: espacamento.xl },
  title: { textAlign: 'center', marginBottom: espacamento.sm },
  descricao: { color: cores.textSecondary, textAlign: 'center', marginBottom: espacamento.md },
  badgesRow: { flexDirection: 'row', alignItems: 'center' },
  participantes: { color: cores.textSecondary, marginLeft: espacamento.sm },
  progressCard: {},
  progressLabels: { flexDirection: 'row', justifyContent: 'space-between', marginTop: espacamento.md },
  contribuicao: { color: cores.textSecondary, marginTop: espacamento.xs },
  concluido: { flexDirection: 'row', alignItems: 'center', marginTop: espacamento.md },
  infoRow: { flexDirection: 'row', alignItems: 'flex-start', marginTop: espacamento.lg },
  infoText: { color: cores.textSecondary, marginLeft: espacamento.xs, flex: 1 },
});
