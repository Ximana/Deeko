import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { View, ScrollView, Alert, ActivityIndicator, AppState, StyleSheet } from 'react-native';
import { Texto as Text, Cabecalho, Cartao, Botao, Icone, LinhaCopiavel, EstadoVazio } from '../../components';
import { espacamento, tipografia, raio } from '../../theme';
import { useTema } from '../../context/ContextoTema';
import { eventos as eventosExemplo } from '../../utils/dadosSimulados';
import { obterEventosComEstado, definirInscricaoEvento } from '../../utils/eventos';
import { obterPagamentoEvento, criarPagamentoEvento, removerPagamentoEvento } from '../../utils/inscricoesEvento';
import { formatarKz, formatarReferencia, formatarDataHora } from '../../utils/subscricao';

const INTERVALO_VERIFICACAO_MS = 5000;

const PASSOS = [
  'Num ATM Multicaixa: Pagamentos › Pagamentos por referência.',
  'Ou no Multicaixa Express / internet banking: Pagamentos › Pagamento por referência.',
  'Indica a entidade, a referência e o montante exacto.',
  'Depois de pagares, a inscrição passa a "Confirmada" (verificamos sozinhos, ou toca em "Já paguei").',
];

/**
 * Pagamento da inscrição num evento DE EXEMPLO (sessão demo; params: { eventoId }). Mostra uma referência Multicaixa fictícia que
 * «se paga» ao fim de alguns segundos (`utils/inscricoesEvento.js`, só neste telemóvel). NADA aqui é cobrado.
 *
 * As CONTAS REAIS não passam por aqui (Fase 13): escolhem a forma de pagamento em `EcraPagamentoEvento` e acompanham-no em
 * `EcraEstadoPagamento`; a inscrição só confirma quando o webhook do fornecedor chega ao servidor.
 */
export default function EcraPagamentoInscricao({ navigation, route }) {
  const { cores } = useTema();
  const styles = useMemo(() => criarEstilos(cores), [cores]);
  const { eventoId } = route.params ?? {};
  const [evento, setEvento] = useState(null);
  const [pagamento, setPagamento] = useState(null);
  const [carregado, setCarregado] = useState(false);
  const [aVerificar, setAVerificar] = useState(false);
  const [ainda, setAinda] = useState(false);

  const carregar = useCallback(async () => {
    const [todos, pag] = await Promise.all([obterEventosComEstado(eventosExemplo), obterPagamentoEvento(eventoId)]);
    setEvento(todos.find(e => e.id === eventoId) ?? null);
    setPagamento(pag);
    setCarregado(true);
    return pag;
  }, [eventoId]);

  useEffect(() => {
    carregar();
  }, [carregar]);

  const carregarRef = useRef(carregar);
  carregarRef.current = carregar;
  const pendente = pagamento?.estado === 'PENDENTE';

  // Pergunta pelo estado enquanto está pendente e quando a app volta ao primeiro plano.
  useEffect(() => {
    if (!pendente) return undefined;
    const intervalo = setInterval(() => carregarRef.current(), INTERVALO_VERIFICACAO_MS);
    const sub = AppState.addEventListener('change', e => e === 'active' && carregarRef.current());
    return () => {
      clearInterval(intervalo);
      sub.remove();
    };
  }, [pendente]);

  const verificar = async () => {
    setAVerificar(true);
    setAinda(false);
    const pag = await carregar();
    setAVerificar(false);
    if (pag?.estado === 'PENDENTE') setAinda(true);
  };

  const novaReferencia = async () => {
    setPagamento(await criarPagamentoEvento(evento));
  };

  const cancelarInscricao = () =>
    Alert.alert('Cancelar inscrição', 'Se já pagaste, não cances. Queres mesmo cancelar esta inscrição?', [
      { text: 'Voltar', style: 'cancel' },
      {
        text: 'Cancelar inscrição',
        style: 'destructive',
        onPress: async () => {
          const origem = eventosExemplo.find(e => e.id === eventoId)?.inscrito ?? false;
          await definirInscricaoEvento(eventoId, false, origem);
          await removerPagamentoEvento(eventoId);
          navigation.goBack();
        },
      },
    ]);

  const cabecalho = <Cabecalho title="Pagamento da inscrição" onBack={() => navigation.goBack()} />;

  if (!carregado) {
    return (
      <View style={{ flex: 1, backgroundColor: cores.background }}>
        {cabecalho}
        <ActivityIndicator color={cores.primaryText} style={{ marginTop: espacamento.xxxl }} />
      </View>
    );
  }
  if (!evento || !pagamento) {
    return (
      <View style={{ flex: 1, backgroundColor: cores.background }}>
        {cabecalho}
        <EstadoVazio
          icon="credit-card"
          title="Sem pagamento por fazer"
          description="Não há nenhuma referência de pagamento para este evento."
          action={<Botao title="Voltar" variant="secondary" fullWidth={false} onPress={() => navigation.goBack()} />}
        />
      </View>
    );
  }

  const estado = pagamento.estado;
  const r = pagamento.referencia;

  return (
    <View style={{ flex: 1, backgroundColor: cores.background }}>
      {cabecalho}
      <ScrollView contentContainerStyle={styles.conteudo} showsVerticalScrollIndicator={false}>
        {pagamento.simulado ? (
          <Cartao style={{ marginBottom: espacamento.md }}>
            <Text style={[tipografia.bodySmall, { color: cores.textSecondary }]}>
              Pagamento de demonstração: nada é cobrado e a referência é fictícia (confirma sozinha ao fim de ~30 s).
            </Text>
          </Cartao>
        ) : null}

        <View style={styles.resumo}>
          <View style={{ flex: 1 }}>
            <Text style={tipografia.subtitle} numberOfLines={2}>{evento.titulo}</Text>
            <Text style={[tipografia.bodySmall, { color: cores.textSecondary }]}>Inscrição · referência Multicaixa</Text>
          </View>
          <Text style={tipografia.h2}>{formatarKz(pagamento.valor)}</Text>
        </View>

        {estado === 'PAGO' ? (
          <View style={styles.resultado}>
            <View style={[styles.resultadoIcone, { backgroundColor: cores.primary }]}>
              <Icone name="check" size={28} color={cores.textOnPrimary} />
            </View>
            <Text style={[tipografia.h2, styles.centrado]}>Inscrição confirmada</Text>
            <Text style={[tipografia.body, styles.resultadoTexto]}>
              Pagamento recebido{pagamento.pagoEm ? ` a ${formatarDataHora(pagamento.pagoEm)}` : ''}. Já estás na lista de inscritos como confirmado.
            </Text>
            <Botao title="Ver evento" onPress={() => navigation.goBack()} style={{ marginTop: espacamento.lg }} />
          </View>
        ) : null}

        {estado === 'EXPIRADO' ? (
          <View style={styles.resultado}>
            <View style={[styles.resultadoIcone, { backgroundColor: cores.errorSoft }]}>
              <Icone name="alert-circle" size={28} color={cores.error} />
            </View>
            <Text style={[tipografia.h2, styles.centrado]}>A referência expirou</Text>
            <Text style={[tipografia.body, styles.resultadoTexto]}>
              Passou o prazo para pagar. Não foi cobrado nada. Gera uma nova referência para manteres a vaga.
            </Text>
            <Botao title="Gerar nova referência" onPress={novaReferencia} style={{ marginTop: espacamento.lg }} />
            <Botao title="Cancelar inscrição" variant="ghost" onPress={cancelarInscricao} />
          </View>
        ) : null}

        {estado === 'PENDENTE' ? (
          <>
            <View style={styles.estadoPendente}>
              <ActivityIndicator size="small" color={cores.primaryText} />
              <Text style={[tipografia.bodySmall, { color: cores.textSecondary, marginLeft: espacamento.sm, flex: 1 }]}>
                A aguardar o teu pagamento. A inscrição fica confirmada assim que for paga.
              </Text>
            </View>

            <Cartao>
              <LinhaCopiavel label="Entidade" valor={r.entidade} />
              <LinhaCopiavel label="Referência" valor={String(r.numero).replace(/\D/g, '')} valorExibido={formatarReferencia(r.numero)} />
              <LinhaCopiavel label="Montante" valor={String(pagamento.valor)} valorExibido={formatarKz(pagamento.valor)} copiavel={false} />
              <LinhaCopiavel label="Válida até" valor={formatarDataHora(pagamento.expiraEm)} copiavel={false} />
            </Cartao>

            <Text style={[tipografia.h3, styles.seccao]}>Onde pagar</Text>
            {PASSOS.map((passo, i) => (
              <View key={passo} style={styles.passo}>
                <View style={styles.passoNumero}>
                  <Text style={[tipografia.caption, { color: cores.primaryDark }]}>{i + 1}</Text>
                </View>
                <Text style={[tipografia.bodySmall, { flex: 1, color: cores.textSecondary }]}>{passo}</Text>
              </View>
            ))}

            {ainda ? (
              <Text style={[tipografia.bodySmall, styles.ainda]}>Ainda não recebemos o pagamento. Tenta de novo daqui a pouco.</Text>
            ) : null}
            <Botao title="Já paguei, verificar" loading={aVerificar} onPress={verificar} style={{ marginTop: espacamento.lg }} />
            <Botao title="Cancelar inscrição" variant="ghost" onPress={cancelarInscricao} />
          </>
        ) : null}
      </ScrollView>
    </View>
  );
}

const criarEstilos = (cores) => StyleSheet.create({
  conteudo: { paddingHorizontal: espacamento.lg, paddingTop: espacamento.md, paddingBottom: espacamento.xxxl },
  resumo: { flexDirection: 'row', alignItems: 'center', marginBottom: espacamento.lg, gap: espacamento.md },
  estadoPendente: {
    flexDirection: 'row', alignItems: 'center', padding: espacamento.md, borderRadius: raio.md,
    backgroundColor: cores.primarySoft, marginBottom: espacamento.md,
  },
  seccao: { marginTop: espacamento.xl, marginBottom: espacamento.sm },
  passo: { flexDirection: 'row', alignItems: 'flex-start', marginBottom: espacamento.sm },
  passoNumero: {
    width: 22, height: 22, borderRadius: raio.full, backgroundColor: cores.primarySoft,
    alignItems: 'center', justifyContent: 'center', marginRight: espacamento.sm,
  },
  ainda: { color: cores.textSecondary, textAlign: 'center', marginTop: espacamento.md },
  resultado: { alignItems: 'center', paddingTop: espacamento.lg },
  resultadoIcone: {
    width: 64, height: 64, borderRadius: raio.full, alignItems: 'center', justifyContent: 'center',
    marginBottom: espacamento.md,
  },
  centrado: { textAlign: 'center' },
  resultadoTexto: { textAlign: 'center', color: cores.textSecondary, marginTop: espacamento.sm },
});
