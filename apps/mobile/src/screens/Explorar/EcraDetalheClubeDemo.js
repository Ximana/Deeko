import React, { useState, useCallback, useMemo } from 'react';
import { View, StyleSheet, ScrollView } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Texto as Text, Cabecalho, Cartao, Botao, Icone, Selo, Avatar, VistaFade, EstadoVazio, BannerEvento } from '../../components';
import { espacamento, tipografia, raio } from '../../theme';
import { useTema } from '../../context/ContextoTema';
import { ROTAS } from '../../navigation/rotas';
import { clubes as clubesExemplo } from '../../utils/dadosSimulados';
import { obterClubesComEstado, definirMembroClube, obterKamones, ROTULO_TIPO, rotuloKamones } from '../../utils/clubes';

// Matanga = clube de treino em grupo; quem lá está é Kamone (nunca "membro").
// Mesmo desenho do detalhe de Evento (EcraDetalheEvento): banner 16:9, título,
// selos, cartão de informação, cartão de estado, "Sobre" e botões no fim.
export default function EcraDetalheClubeDemo({ navigation, route }) {
  const { cores } = useTema();
  const styles = useMemo(() => criarEstilos(cores), [cores]);
  const { id } = route.params ?? {};
  const [clube, setClube] = useState(null);
  const [kamones, setKamones] = useState([]);
  const [aGuardar, setAGuardar] = useState(false);
  // Valor de `aMembro` de origem (sem desvios) - para só guardar o que mudou.
  const origemAMembro = useMemo(() => {
    if (!clube) return false;
    return clube.criadoPeloUtilizador ? true : clubesExemplo.find(c => c.id === clube.id)?.aMembro ?? false;
  }, [clube?.id, clube?.criadoPeloUtilizador]); // eslint-disable-line react-hooks/exhaustive-deps

  // Recarrega sempre que se volta ao ecrã (ex.: depois de convidar kamones).
  useFocusEffect(
    useCallback(() => {
      let activo = true;
      obterClubesComEstado(clubesExemplo).then(async dados => {
        const actual = dados.find(c => c.id === id) ?? dados[0];
        if (!activo || !actual) return;
        setClube(actual);
        const lista = await obterKamones(actual);
        if (activo) setKamones(lista);
      });
      return () => {
        activo = false;
      };
    }, [id]),
  );

  if (!clube) {
    return (
      <View style={{ flex: 1, backgroundColor: cores.background }}>
        <Cabecalho title="Matanga" onBack={() => navigation.goBack()} />
        <EstadoVazio icon="users" title="Matanga indisponível" description="Esta Matanga já não está disponível." />
      </View>
    );
  }

  const alternarAdesao = async () => {
    const novoEstado = !clube.aMembro;
    setAGuardar(true);
    // Optimista: actualiza o ecrã já, e só depois confirma no armazenamento.
    setClube(actual => ({
      ...actual,
      aMembro: novoEstado,
      membros: actual.membros + (novoEstado ? 1 : -1),
    }));
    await definirMembroClube(clube.id, novoEstado, origemAMembro);
    setAGuardar(false);
  };

  const convidar = () => navigation.navigate(ROTAS.CONVIDAR_KAMONES, { id: clube.id });
  // Quem criou a Matanga não "sai" dela (ainda não há eliminar Matanga).
  const podeSair = !clube.criadoPeloUtilizador;

  return (
    <View style={{ flex: 1, backgroundColor: cores.background }}>
      <Cabecalho title="Matanga" onBack={() => navigation.goBack()} />
      <ScrollView contentContainerStyle={styles.container}>
        <VistaFade style={styles.hero}>
          <BannerEvento uri={clube.capaUri} tipo={clube.tipo} tamanhoIcone={34} style={styles.banner} />
          <Text style={[tipografia.h2, styles.title]}>{clube.nome}</Text>
          <View style={styles.badgesRow}>
            <Selo label={rotuloKamones(clube.membros)} tone="neutral" />
            <Selo label={clube.privada ? 'Só por convite' : 'Aberta a todos'} tone="neutral" />
          </View>
        </VistaFade>

        <VistaFade delay={60}>
          <Cartao style={{ marginBottom: espacamento.md }}>
            <View style={styles.infoRow}>
              <Icone name="activity" size={16} color={cores.textSecondary} />
              <Text style={[tipografia.bodySmall, styles.infoText]}>{ROTULO_TIPO[clube.tipo] ?? 'Actividade'}</Text>
            </View>
            {clube.local ? (
              <View style={styles.infoRow}>
                <Icone name="map-pin" size={16} color={cores.textSecondary} />
                <Text style={[tipografia.bodySmall, styles.infoText]}>{clube.local}</Text>
              </View>
            ) : null}
            <View style={[styles.infoRow, { marginBottom: 0 }]}>
              <Icone name={clube.privada ? 'lock' : 'users'} size={16} color={cores.textSecondary} />
              <Text style={[tipografia.bodySmall, styles.infoText]}>
                {clube.privada ? 'Só entra quem for convidado' : 'Qualquer pessoa pode juntar-se como Kamone'}
              </Text>
            </View>
          </Cartao>

          {clube.aMembro ? (
            <Cartao style={[{ marginBottom: espacamento.md }, styles.estadoCartao]}>
              <View style={styles.estadoLinha}>
                <Icone name="check-circle" size={20} color={cores.primaryText} />
                <View style={styles.estadoTextos}>
                  <Text style={tipografia.subtitle}>És Kamone desta Matanga</Text>
                  <Text style={[tipografia.bodySmall, { color: cores.textSecondary }]}>
                    Treina em grupo e convida mais Kamones para a malta crescer.
                  </Text>
                </View>
              </View>
            </Cartao>
          ) : null}

          {clube.descricao ? (
            <Cartao style={{ marginBottom: espacamento.md }}>
              <Text style={[tipografia.subtitle, { marginBottom: espacamento.xs }]}>Sobre a Matanga</Text>
              <Text style={[tipografia.body, { color: cores.textSecondary }]}>{clube.descricao}</Text>
            </Cartao>
          ) : null}

          {kamones.length ? (
            <Cartao style={{ marginBottom: espacamento.lg }}>
              <Text style={[tipografia.subtitle, { marginBottom: espacamento.sm }]}>Kamones</Text>
              <View style={styles.membrosRow}>
                {kamones.map(kamone => (
                  <View key={kamone.id} style={styles.membro}>
                    <Avatar nome={kamone.nome} uri={kamone.avatarUrl} size={48} iconeSemFoto />
                    <Text style={[tipografia.caption, styles.membroNome]} numberOfLines={1}>
                      {kamone.nome.split(' ')[0]}
                    </Text>
                  </View>
                ))}
              </View>
            </Cartao>
          ) : null}

          {clube.aMembro ? (
            <Botao
              title="Convidar Kamones"
              icon={<Icone name="user-plus" size={16} color={cores.textOnPrimary} />}
              onPress={convidar}
            />
          ) : null}

          {!clube.aMembro || podeSair ? (
            <Botao
              title={clube.aMembro ? 'Sair da Matanga' : 'Juntar-me à Matanga'}
              variant={clube.aMembro ? 'secondary' : 'primary'}
              loading={aGuardar}
              onPress={alternarAdesao}
              style={{ marginTop: clube.aMembro ? espacamento.sm : 0 }}
            />
          ) : null}
        </VistaFade>
      </ScrollView>
    </View>
  );
}

const criarEstilos = (cores) => StyleSheet.create({
  container: { paddingHorizontal: espacamento.lg, paddingTop: espacamento.lg, paddingBottom: espacamento.xxxl },
  hero: { alignItems: 'center', marginBottom: espacamento.lg },
  banner: { width: '100%', aspectRatio: 16 / 9, borderRadius: raio.lg, marginBottom: espacamento.md },
  title: { textAlign: 'center', marginBottom: espacamento.sm },
  badgesRow: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: espacamento.xs },
  infoRow: { flexDirection: 'row', alignItems: 'center', marginBottom: espacamento.xs },
  infoText: { color: cores.textSecondary, marginLeft: espacamento.sm, flex: 1 },
  estadoCartao: { backgroundColor: cores.primarySoft },
  estadoLinha: { flexDirection: 'row', alignItems: 'flex-start' },
  estadoTextos: { flex: 1, marginLeft: espacamento.sm },
  membrosRow: { flexDirection: 'row', flexWrap: 'wrap', rowGap: espacamento.md },
  membro: { alignItems: 'center', marginRight: espacamento.lg, width: 56 },
  membroNome: { marginTop: espacamento.xs, color: cores.textSecondary },
});
