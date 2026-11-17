import React, { useState, useCallback, useMemo } from 'react';
import { View, StyleSheet, ScrollView, Alert } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import {
  Texto as Text, Cabecalho, Cartao, Botao, Icone, LogoMarca, Selo, BarraProgresso, VistaFade, BannerEvento,
  MapaPercurso, SeccaoRecolhivel, Avatar,
} from '../../components';
import { espacamento, tipografia, raio } from '../../theme';
import { useTema } from '../../context/ContextoTema';
import { ROTAS } from '../../navigation/rotas';
import { eventos as eventosExemplo, obterParceiro, percursoEventoPorId, inscritosEventoPorId } from '../../utils/dadosSimulados';
import { regiaoDoPercurso } from '../../utils/formatosActividade';
import { formatarKz, formatarDataHora } from '../../utils/subscricao';
import { obterPagamentoEvento, criarPagamentoEvento, removerPagamentoEvento, estadoInscricao } from '../../utils/inscricoesEvento';
import { obterEventosComEstado, obterEventosCriados, definirInscricaoEvento } from '../../utils/eventos';

function formatarData(iso) {
  return new Date(iso).toLocaleDateString('pt-PT', {
    weekday: 'long', day: '2-digit', month: 'long', hour: '2-digit', minute: '2-digit',
  });
}

export default function EcraDetalheEventoDemo({ navigation, route }) {
  const { cores } = useTema();
  const styles = useMemo(() => criarEstilos(cores), [cores]);
  const { id } = route.params ?? {};
  const [evento, setEvento] = useState(null);
  // Valor "de origem" (antes de qualquer desvio local de inscrição) -
  // precisa-se dele para saber, ao alternar a inscrição, se se está a
  // voltar ao ponto de partida (ver utils/eventos.js).
  const [eventoOrigem, setEventoOrigem] = useState(null);
  const [aGuardar, setAGuardar] = useState(false);
  const [pagamento, setPagamento] = useState(null);

  useFocusEffect(
    useCallback(() => {
      let activo = true;
      (async () => {
        const [dados, criados, pag] = await Promise.all([
          obterEventosComEstado(eventosExemplo),
          obterEventosCriados(),
          obterPagamentoEvento(id),
        ]);
        const encontrado = dados.find(e => e.id === id) ?? dados[0];
        const origem = [...criados, ...eventosExemplo].find(e => e.id === encontrado.id);
        if (!activo) return;
        setEvento(encontrado);
        setPagamento(pag);
        setEventoOrigem(origem ?? encontrado);
      })();
      return () => {
        activo = false;
      };
    }, [id]),
  );

  if (!evento) return null;

  const patrocinador = obterParceiro(evento.patrocinadorId);
  const cheio = evento.participantes >= evento.capacidade && !evento.inscrito;
  const pago = evento.preco > 0;
  const inscricao = estadoInscricao(evento, pagamento);
  const percurso = evento.percurso ?? percursoEventoPorId[evento.id] ?? null;
  const regulamento = evento.regulamento ?? [];
  const amostraInscritos = (inscritosEventoPorId[evento.id] ?? []).slice(0, 4);

  const abrirPagamento = () => navigation.navigate(ROTAS.PAGAMENTO_INSCRICAO, { eventoId: evento.id });
  const abrirInscritos = () => navigation.navigate(ROTAS.LISTA_INSCRITOS, { id: evento.id });

  const inscrever = async () => {
    if (cheio) {
      Alert.alert('Evento cheio', 'Este evento já atingiu a capacidade máxima de inscrições.');
      return;
    }
    setAGuardar(true);
    try {
      await definirInscricaoEvento(evento.id, true, eventoOrigem?.inscrito ?? false);
      setEvento(actual => ({ ...actual, inscrito: true, participantes: actual.participantes + 1 }));
      if (pago) {
        // Evento pago: gera a referência e leva logo ao pagamento. A inscrição
        // só fica CONFIRMADA depois de paga.
        setPagamento(await criarPagamentoEvento(evento));
        abrirPagamento();
      }
    } finally {
      setAGuardar(false);
    }
  };

  const novaReferencia = async () => {
    setPagamento(await criarPagamentoEvento(evento));
    abrirPagamento();
  };

  const cancelar = () =>
    Alert.alert(
      'Cancelar inscrição',
      inscricao === 'CONFIRMADA' && pago
        ? 'A tua inscrição já está paga. Queres mesmo cancelá-la?'
        : 'Queres mesmo cancelar a tua inscrição?',
      [
        { text: 'Voltar', style: 'cancel' },
        {
          text: 'Cancelar inscrição',
          style: 'destructive',
          onPress: async () => {
            setAGuardar(true);
            await definirInscricaoEvento(evento.id, false, eventoOrigem?.inscrito ?? false);
            await removerPagamentoEvento(evento.id);
            setEvento(actual => ({ ...actual, inscrito: false, participantes: Math.max(0, actual.participantes - 1) }));
            setPagamento(null);
            setAGuardar(false);
          },
        },
      ],
    );

  return (
    <View style={{ flex: 1, backgroundColor: cores.background }}>
      <Cabecalho title="Evento" onBack={() => navigation.goBack()} />
      <ScrollView contentContainerStyle={styles.container}>
        <VistaFade style={styles.hero}>
          <BannerEvento uri={evento.bannerUrl} tipo={evento.tipo} tamanhoIcone={34} style={styles.banner} />
          <Text style={[tipografia.h2, styles.title]}>{evento.titulo}</Text>
          <View style={styles.badgesRow}>
            <Selo label={`Organizado por ${evento.organizador}`} tone="neutral" />
            {evento.patrocinado && !patrocinador ? <Selo label="Patrocinado por parceiro" tone="primary" /> : null}
          </View>
          {patrocinador ? (
            <View style={styles.patrocinio} accessibilityLabel={`Patrocinado por ${patrocinador.nome}`}>
              <Text style={[tipografia.caption, { color: cores.textSecondary }]}>Patrocinado por</Text>
              <LogoMarca marca={patrocinador} size={28} style={{ marginHorizontal: espacamento.sm }} />
              <Text style={tipografia.subtitle}>{patrocinador.nome}</Text>
            </View>
          ) : null}
        </VistaFade>

        <VistaFade delay={60}>
          <Cartao style={{ marginBottom: espacamento.md }}>
            <View style={styles.infoRow}>
              <Icone name="calendar" size={16} color={cores.textSecondary} />
              <Text style={[tipografia.bodySmall, styles.infoText]}>{formatarData(evento.data)}</Text>
            </View>
            <View style={styles.infoRow}>
              <Icone name="map-pin" size={16} color={cores.textSecondary} />
              <Text style={[tipografia.bodySmall, styles.infoText]}>{evento.local}</Text>
            </View>
            {evento.distanciaKm ? (
              <View style={styles.infoRow}>
                <Icone name="flag" size={16} color={cores.textSecondary} />
                <Text style={[tipografia.bodySmall, styles.infoText]}>{String(evento.distanciaKm).replace('.', ',')} km</Text>
              </View>
            ) : null}
            <View style={[styles.infoRow, { marginBottom: 0 }]}>
              <Icone name="credit-card" size={16} color={cores.textSecondary} />
              <Text style={[tipografia.bodySmall, styles.infoText]}>
                {pago ? `Inscrição: ${formatarKz(evento.preco)} (pagamento por referência)` : 'Inscrição gratuita'}
              </Text>
            </View>
          </Cartao>

          {inscricao !== 'NAO_INSCRITO' ? (
            <Cartao style={[{ marginBottom: espacamento.md }, styles.estadoCartao]}>
              <View style={styles.estadoLinha}>
                <Icone
                  name={inscricao === 'CONFIRMADA' ? 'check-circle' : inscricao === 'EXPIRADA' ? 'alert-circle' : 'clock'}
                  size={20}
                  color={inscricao === 'EXPIRADA' ? cores.error : cores.primaryText}
                />
                <View style={{ flex: 1, marginLeft: espacamento.sm }}>
                  <Text style={tipografia.subtitle}>
                    {{ CONFIRMADA: 'Inscrição confirmada', PENDENTE: 'Inscrição pendente de pagamento', EXPIRADA: 'Referência expirada' }[inscricao]}
                  </Text>
                  <Text style={[tipografia.bodySmall, { color: cores.textSecondary }]}>
                    {inscricao === 'CONFIRMADA'
                      ? 'Estás na lista de inscritos como confirmado.'
                      : inscricao === 'PENDENTE'
                        ? `Paga a referência até ${formatarDataHora(pagamento?.expiraEm)} para confirmar a vaga.`
                        : 'Gera uma nova referência para manteres a tua vaga.'}
                  </Text>
                </View>
              </View>
            </Cartao>
          ) : null}

          {evento.descricao ? (
            <Cartao style={{ marginBottom: espacamento.md }}>
              <Text style={[tipografia.subtitle, { marginBottom: espacamento.xs }]}>Sobre o evento</Text>
              <Text style={[tipografia.body, { color: cores.textSecondary }]}>{evento.descricao}</Text>
            </Cartao>
          ) : null}

          {percurso && percurso.length > 1 ? (
            <Cartao style={{ marginBottom: espacamento.md }}>
              <Text style={[tipografia.subtitle, { marginBottom: espacamento.sm }]}>Percurso da prova</Text>
              <MapaPercurso
                coordenadas={percurso}
                regiaoInicial={regiaoDoPercurso(percurso)}
                style={styles.mapa}
                scrollEnabled={false}
                zoomEnabled={false}
                pitchEnabled={false}
              />
              <View style={styles.legendaMapa}>
                <View style={styles.legendaItem}>
                  <View style={[styles.ponto, { backgroundColor: cores.primaryDark }]} />
                  <Text style={[tipografia.caption, { color: cores.textSecondary }]}>Partida</Text>
                </View>
                <View style={styles.legendaItem}>
                  <View style={[styles.ponto, { backgroundColor: cores.primary }]} />
                  <Text style={[tipografia.caption, { color: cores.textSecondary }]}>Chegada</Text>
                </View>
                {evento.distanciaKm ? (
                  <Text style={[tipografia.caption, { color: cores.textSecondary, marginLeft: 'auto' }]}>
                    {String(evento.distanciaKm).replace('.', ',')} km
                  </Text>
                ) : null}
              </View>
            </Cartao>
          ) : null}

          {regulamento.length ? (
            <Cartao style={{ marginBottom: espacamento.md }}>
              <Text style={[tipografia.subtitle, { marginBottom: espacamento.xs }]}>Regulamento</Text>
              {regulamento.map((ponto, i) => (
                <SeccaoRecolhivel key={ponto.titulo} titulo={ponto.titulo} inicialAberta={i === 0} ultima={i === regulamento.length - 1}>
                  <Text style={[tipografia.bodySmall, { color: cores.textSecondary }]}>{ponto.texto}</Text>
                </SeccaoRecolhivel>
              ))}
            </Cartao>
          ) : null}

          <Cartao style={{ marginBottom: espacamento.md }} onPress={abrirInscritos}>
            <View style={styles.inscritosCabecalho}>
              <Text style={[tipografia.subtitle, { flex: 1 }]}>Lista de inscritos</Text>
              <Icone name="chevron-right" size={18} color={cores.textMuted} />
            </View>
            <View style={styles.inscritosAvatares}>
              {amostraInscritos.map((p, i) => (
                <View key={p.id} style={[styles.avatarPilha, i > 0 && { marginLeft: -8 }]}>
                  <Avatar uri={p.avatarUrl} nome={p.nome} size={28} iconeSemFoto />
                </View>
              ))}
              <Text style={[tipografia.bodySmall, { color: cores.textSecondary, marginLeft: amostraInscritos.length ? espacamento.sm : 0 }]}>
                Ver quem está inscrito e se já confirmou o pagamento
              </Text>
            </View>
          </Cartao>

          <Cartao style={{ marginBottom: espacamento.lg }}>
            <BarraProgresso progress={evento.participantes / evento.capacidade} height={10} />
            <View style={styles.progressLabels}>
              <Text style={tipografia.subtitle}>{evento.participantes} / {evento.capacidade} inscritos</Text>
              <Text style={[tipografia.bodySmall, { color: cores.textSecondary }]}>
                {Math.round((evento.participantes / evento.capacidade) * 100)}%
              </Text>
            </View>
          </Cartao>

          {inscricao === 'NAO_INSCRITO' ? (
            <Botao
              title={cheio ? 'Evento cheio' : pago ? `Inscrever-me · ${formatarKz(evento.preco)}` : 'Inscrever-me'}
              disabled={cheio}
              loading={aGuardar}
              onPress={inscrever}
            />
          ) : null}
          {inscricao === 'PENDENTE' ? <Botao title="Pagar inscrição" onPress={abrirPagamento} /> : null}
          {inscricao === 'EXPIRADA' ? <Botao title="Gerar nova referência" onPress={novaReferencia} /> : null}
          {inscricao !== 'NAO_INSCRITO' ? (
            <Botao
              title="Cancelar inscrição"
              variant={inscricao === 'CONFIRMADA' ? 'secondary' : 'ghost'}
              loading={aGuardar}
              onPress={cancelar}
              style={{ marginTop: inscricao === 'CONFIRMADA' ? 0 : espacamento.xs }}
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
  patrocinio: { flexDirection: 'row', alignItems: 'center', marginTop: espacamento.md },
  infoRow: { flexDirection: 'row', alignItems: 'center', marginBottom: espacamento.xs },
  infoText: { color: cores.textSecondary, marginLeft: espacamento.sm, flex: 1 },
  estadoCartao: { backgroundColor: cores.primarySoft },
  estadoLinha: { flexDirection: 'row', alignItems: 'flex-start' },
  mapa: { height: 200, borderRadius: raio.md, overflow: 'hidden' },
  legendaMapa: { flexDirection: 'row', alignItems: 'center', gap: espacamento.md, marginTop: espacamento.sm },
  legendaItem: { flexDirection: 'row', alignItems: 'center', gap: espacamento.xs },
  ponto: { width: 10, height: 10, borderRadius: raio.full },
  inscritosCabecalho: { flexDirection: 'row', alignItems: 'center' },
  inscritosAvatares: { flexDirection: 'row', alignItems: 'center', marginTop: espacamento.sm },
  avatarPilha: { borderRadius: raio.full, borderWidth: 2, borderColor: cores.surface },
  progressLabels: { flexDirection: 'row', justifyContent: 'space-between', marginTop: espacamento.md },
});
