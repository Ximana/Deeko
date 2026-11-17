import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { View, ScrollView, StyleSheet, RefreshControl, ActivityIndicator } from 'react-native';
import {
  Texto as Text, Cabecalho, Cartao, Botao, Selo, VistaFade, CartaoPlano, ItemLista, Icone, EstadoVazio,
} from '../../components';
import { espacamento, tipografia } from '../../theme';
import { useTema } from '../../context/ContextoTema';
import { useSubscricao } from '../../context/ContextoSubscricao';
import { ROTAS } from '../../navigation/rotas';
import { BENEFICIOS, DIAS_AVISO_RENOVACAO } from '../../config/subscricao';
import { RESUMO_POLITICA } from '../../config/politicaSubscricao';
import {
  diasRestantes, duracaoTexto, estadoEfectivo, formatarData, formatarKz, poupancaPercentual, rotuloEstado,
  rotuloMetodo, tomEstado,
} from '../../utils/subscricao';

const MAX_HISTORICO = 5;

/**
 * Subscrição: mostra a subscrição activa (se existir), os planos reais, o
 * que está incluído e os pagamentos recentes. Escolher um plano leva ao
 * ecrã de pagamento (EcraPagamentoSubscricao). O pagamento é único por
 * período - não há renovação automática.
 *
 * Aberto a partir do botão "Subscrição" do cabeçalho de marca (CabecalhoMarca)
 * e do Perfil - vive na pilha raiz, por isso abre igual em todas as abas.
 */
export default function EcraSubscricao({ navigation }) {
  const { cores } = useTema();
  const styles = useMemo(() => criarEstilos(cores), [cores]);
  const {
    planos, estadoPlanos, carregarPlanos, subscricao, subscricaoActiva, estadoSubscricao, pagamentos, pagamentoPendente,
    aCarregar, actualizar,
  } = useSubscricao();
  const [planoId, setPlanoId] = useState(null);

  useEffect(() => {
    if (estadoPlanos === 'idle') carregarPlanos();
  }, [estadoPlanos, carregarPlanos]);

  // Plano seleccionado por omissão: o actual (se estiver a renovar) ou o primeiro.
  useEffect(() => {
    if (planoId || !planos.length) return;
    setPlanoId((planos.find(p => p.id === subscricao?.planoId) ?? planos[0]).id);
  }, [planos, planoId, subscricao]);

  const planoEscolhido = planos.find(p => p.id === planoId) ?? null;
  const dias = subscricaoActiva ? diasRestantes(subscricao.fim) : 0;
  const aAcabar = subscricaoActiva && dias <= DIAS_AVISO_RENOVACAO;

  const aoPuxar = useCallback(() => {
    carregarPlanos();
    actualizar();
  }, [carregarPlanos, actualizar]);

  const abrirPagamento = id => navigation.navigate(ROTAS.SUBSCRICAO_ESTADO, { pagamentoId: id });

  return (
    <View style={{ flex: 1, backgroundColor: cores.background }}>
      <Cabecalho title="Subscrição" onBack={() => navigation.goBack()} />
      <ScrollView
        contentContainerStyle={styles.conteudo}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={aCarregar} onRefresh={aoPuxar} tintColor={cores.primaryText} />}>

        {subscricaoActiva ? (
          <VistaFade>
            <Cartao style={styles.activa}>
              <View style={styles.activaTopo}>
                <Selo label="Subscrição activa" tone="primary" />
                <Text style={[tipografia.caption, { color: cores.textSecondary }]}>{subscricao.planoNome}</Text>
              </View>
              <Text style={[tipografia.h2, styles.activaTitulo]}>
                Válida até {formatarData(subscricao.fim)}
              </Text>
              <Text style={[tipografia.body, { color: cores.textSecondary }]}>
                {dias === 1 ? 'Falta 1 dia.' : `Faltam ${dias} dias.`}
                {aAcabar ? ' Prolonga agora para não perderes os benefícios.' : ''}
              </Text>
            </Cartao>
          </VistaFade>
        ) : null}

        {!subscricaoActiva && (estadoSubscricao === 'EXPIRADA' || estadoSubscricao === 'CANCELADA') ? (
          <VistaFade>
            <Cartao style={styles.terminada}>
              <Selo label={estadoSubscricao === 'EXPIRADA' ? 'Subscrição expirada' : 'Subscrição cancelada'} tone="neutral" />
              <Text style={[tipografia.body, styles.terminadaTexto]}>
                {estadoSubscricao === 'EXPIRADA'
                  ? `O plano ${subscricao.planoNome} terminou a ${formatarData(subscricao.fim)}. Os anúncios voltaram: renova quando quiseres.`
                  : `O plano ${subscricao.planoNome} foi cancelado${subscricao.motivoFim === 'REEMBOLSO' ? ' com o reembolso' : ''} a ${formatarData(subscricao.fim)}. Os anúncios voltaram.`}
              </Text>
            </Cartao>
          </VistaFade>
        ) : null}

        {pagamentoPendente ? (
          <Cartao style={styles.pendente} onPress={() => abrirPagamento(pagamentoPendente.id)}>
            <View style={styles.pendenteLinha}>
              <Icone name="clock" size={20} color={cores.primaryDark} />
              <View style={{ flex: 1, marginLeft: espacamento.md }}>
                <Text style={tipografia.subtitle}>Tens um pagamento por concluir</Text>
                <Text style={[tipografia.bodySmall, { color: cores.textSecondary }]}>
                  {pagamentoPendente.planoNome} · {formatarKz(pagamentoPendente.valor)} · {rotuloMetodo(pagamentoPendente.metodo)}
                </Text>
              </View>
              <Icone name="chevron-right" size={18} color={cores.textMuted} />
            </View>
          </Cartao>
        ) : null}

        <VistaFade delay={80}>
          <Text style={[tipografia.h3, styles.seccao]}>
            {subscricaoActiva ? 'Prolongar a subscrição' : 'Escolhe o teu plano'}
          </Text>

          {estadoPlanos === 'a_carregar' && !planos.length ? (
            <ActivityIndicator color={cores.primaryText} style={{ marginVertical: espacamento.xl }} />
          ) : null}

          {estadoPlanos === 'erro' && !planos.length ? (
            <EstadoVazio
              icon="wifi-off"
              title="Não foi possível carregar os planos"
              description="Verifica a ligação à internet e tenta novamente."
              action={<Botao title="Tentar novamente" onPress={carregarPlanos} fullWidth={false} />}
            />
          ) : null}

          {planos.map(plano => (
            <CartaoPlano
              key={plano.id}
              plano={plano}
              seleccionado={plano.id === planoId}
              poupanca={poupancaPercentual(plano, planos)}
              onPress={() => setPlanoId(plano.id)}
            />
          ))}

          {planoEscolhido ? (
            <View style={styles.accoes}>
              <Botao
                title={subscricaoActiva
                  ? `Prolongar ${duracaoTexto(planoEscolhido.duracaoDias)} · ${formatarKz(planoEscolhido.preco)}`
                  : `Continuar · ${formatarKz(planoEscolhido.preco)}`}
                onPress={() => navigation.navigate(ROTAS.SUBSCRICAO_PAGAMENTO, { planoId: planoEscolhido.id })}
              />
              <Text style={[tipografia.caption, styles.nota]}>
                {RESUMO_POLITICA}
              </Text>
              <Botao title="Cancelamento e reembolso" variant="ghost" onPress={() => navigation.navigate(ROTAS.SUBSCRICAO_POLITICA)} />
            </View>
          ) : null}
        </VistaFade>

        <VistaFade delay={160}>
          <Text style={[tipografia.h3, styles.seccao, styles.seccaoSeparada]}>O que inclui</Text>
          <Cartao>
            {BENEFICIOS.map((b, indice) => (
              <View key={b.id} style={[styles.beneficio, indice > 0 && styles.beneficioSeparado]}>
                <View style={{ flex: 1 }}>
                  <Text style={tipografia.subtitle}>{b.titulo}</Text>
                  <Text style={[tipografia.bodySmall, { color: cores.textSecondary }]}>{b.texto}</Text>
                </View>
                {b.estado === 'EM_BREVE' ? <Selo label="Em breve" tone="neutral" /> : null}
                {b.estado === 'ACTIVO' && subscricaoActiva ? <Selo label="A usar" tone="primary" /> : null}
              </View>
            ))}
          </Cartao>
        </VistaFade>

        {pagamentos.length ? (
          <VistaFade delay={220}>
            <Text style={[tipografia.h3, styles.seccao, styles.seccaoSeparada]}>Pagamentos recentes</Text>
            <Cartao style={styles.historico}>
              {pagamentos.slice(0, MAX_HISTORICO).map(p => (
                <ItemLista
                  key={p.id}
                  title={`${p.planoNome} · ${formatarKz(p.valor)}`}
                  subtitle={`${rotuloMetodo(p.metodo)} · ${formatarData(p.criadoEm)}`}
                  right={<Selo label={rotuloEstado(estadoEfectivo(p))} tone={tomEstado(estadoEfectivo(p))} />}
                  showChevron
                  onPress={() => abrirPagamento(p.id)}
                />
              ))}
            </Cartao>
          </VistaFade>
        ) : null}
      </ScrollView>
    </View>
  );
}

const criarEstilos = (cores) => StyleSheet.create({
  conteudo: { paddingHorizontal: espacamento.lg, paddingTop: espacamento.sm, paddingBottom: espacamento.xxxl },
  activa: { marginBottom: espacamento.lg, backgroundColor: cores.primarySoft },
  activaTopo: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  activaTitulo: { marginTop: espacamento.md, marginBottom: espacamento.xs },
  terminada: { marginBottom: espacamento.lg },
  terminadaTexto: { marginTop: espacamento.sm, color: cores.textSecondary },
  pendente: { marginBottom: espacamento.lg },
  pendenteLinha: { flexDirection: 'row', alignItems: 'center' },
  seccao: { marginBottom: espacamento.md },
  seccaoSeparada: { marginTop: espacamento.xl },
  accoes: { marginTop: espacamento.md },
  nota: { textAlign: 'center', color: cores.textSecondary, marginTop: espacamento.sm },
  beneficio: { flexDirection: 'row', alignItems: 'center' },
  beneficioSeparado: { marginTop: espacamento.lg },
  historico: { paddingVertical: espacamento.xs },
});
