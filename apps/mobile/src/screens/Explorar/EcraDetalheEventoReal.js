import React, { useCallback, useMemo, useState } from 'react';
import { View, StyleSheet, ScrollView } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import {
  Texto as Text, Cabecalho, Cartao, Botao, Icone, Selo, VistaFade, EstadoVazio, BannerEvento, BotaoIcone, MenuOpcoes,
} from '../../components';
import { espacamento, tipografia, raio } from '../../theme';
import { useTema } from '../../context/ContextoTema';
import { useAutenticacao } from '../../context/ContextoAutenticacao';
import { ROTAS } from '../../navigation/rotas';
import { ROTULO_TIPO } from '../../utils/clubes';
import {
  accaoPrincipalEvento, formatarPreco, podePedirReembolsoEvento, quandoEmLuanda, textoEstadoInscricao, vagasLivres,
} from '../../utils/comunidade';
import { resumoFinanceiro } from '../../utils/eventosPagos';
import { formatarDataHora } from '../../utils/subscricao';
import { cancelarEvento, cancelarInscricaoNoEvento, inscreverNoEvento, obterEvento, obterFinanceiroDoEvento } from '../../services/firebase';
import { confirmar, useAccao } from './componentesComunidade';

/**
 * Detalhe do evento (conta real; gratuito ou pago). A inscrição é uma Function (transacção): nunca passa do limite de vagas,
 * mesmo com muita gente a inscrever-se ao mesmo tempo. O botão principal depende de quem és e da hora:
 * inscrever / pedir inscrição / aguardar aprovação / cancelar inscrição / confirmar presença (janela do check-in) / gerir.
 * EVENTO PAGO (Fase 13): «Inscrever-me · X Kz» leva à escolha da forma de pagamento; a vaga fica reservada até ao prazo e a
 * inscrição só confirma quando o webhook chega; depois de paga, cancelar = pedir reembolso (até 24 h antes). O organizador
 * vê a receita (arrecadado, comissão, a receber) e o estado do repasse.
 */
export default function EcraDetalheEventoReal({ navigation, route }) {
  const { cores } = useTema();
  const styles = useMemo(() => criarEstilos(cores), [cores]);
  const { utilizador } = useAutenticacao();
  const uid = utilizador?.id;
  const { id } = route.params ?? {};
  const { aTrabalhar, executar } = useAccao();
  const [estado, setEstado] = useState({ carregando: true, evento: null, dinheiro: null });
  const [menu, setMenu] = useState(false);

  const carregar = useCallback(async () => {
    try {
      const evento = await obterEvento(uid, id);
      // O dinheiro só interessa (e só se lê) ao organizador de um evento pago.
      const dinheiro = evento?.eOrganizador && evento.preco > 0 ? await obterFinanceiroDoEvento(id).catch(() => null) : null;
      setEstado({ carregando: false, evento, dinheiro });
    } catch {
      setEstado({ carregando: false, evento: null, dinheiro: null });
    }
  }, [uid, id]);
  useFocusEffect(useCallback(() => { carregar(); }, [carregar]));

  const { evento } = estado;
  if (!evento) {
    return (
      <View style={{ flex: 1, backgroundColor: cores.background }}>
        <Cabecalho title="Evento" onBack={() => navigation.goBack()} />
        {estado.carregando ? <Text style={[tipografia.bodySmall, styles.nota]}>A carregar…</Text>
          : <EstadoVazio icon="calendar" title="Evento indisponível" description="Este evento já não existe ou é só para Kamones de uma Matanga." />}
      </View>
    );
  }

  const accao = accaoPrincipalEvento(evento);
  const vagas = vagasLivres(evento);
  const inscrever = () => executar(() => inscreverNoEvento(id), { erro: 'Não foi possível inscrever', aoConcluir: carregar }).then(ok => { if (!ok) carregar(); });
  const irParaPagamento = () => navigation.navigate(ROTAS.PAGAMENTO_EVENTO, { eventoId: id });
  const continuarPagamento = () => navigation.navigate(ROTAS.SUBSCRICAO_ESTADO, { pagamentoId: evento.pagamentoId });
  const cancelarInscr = () => confirmar('Cancelar inscrição', evento.aguardaPagamento ? 'A vaga reservada é libertada e não pagas nada.' : 'Perdes a vaga neste evento.', 'Cancelar inscrição', () =>
    executar(() => cancelarInscricaoNoEvento(id), { erro: 'Não foi possível cancelar', aoConcluir: carregar }));
  const cancelarEv = () => confirmar('Cancelar evento', evento.preco > 0
    ? 'Todos os inscritos recebem um aviso e os pagamentos são reembolsados (não há repasse deste evento). Não se pode desfazer.'
    : 'Todos os inscritos recebem um aviso. Não se pode desfazer.', 'Cancelar evento', () =>
    executar(() => cancelarEvento(id), { erro: 'Não foi possível cancelar o evento', aoConcluir: carregar }));

  const opcoes = evento.eOrganizador && !evento.cancelado ? [
    { icon: 'edit-2', label: 'Editar evento', onPress: () => navigation.navigate(ROTAS.CRIAR_EVENTO, { id }) },
    { icon: 'x-circle', label: 'Cancelar evento', perigo: true, onPress: cancelarEv },
  ] : [];
  const estadoTexto = textoEstadoInscricao(evento);
  const receita = evento.eOrganizador && evento.preco > 0 && !evento.cancelado
    ? resumoFinanceiro(estado.dinheiro?.financeiro ?? null, estado.dinheiro?.repasse ?? null, { fimMs: evento.fimMs ?? evento.dataMs })
    : null;

  return (
    <View style={{ flex: 1, backgroundColor: cores.background }}>
      <Cabecalho title="Evento" onBack={() => navigation.goBack()}
        right={opcoes.length ? <BotaoIcone name="more-horizontal" onPress={() => setMenu(true)} accessibilityLabel="Mais opções" /> : null} />
      <MenuOpcoes visivel={menu} onFechar={() => setMenu(false)} opcoes={opcoes} titulo={evento.titulo} />
      <ScrollView contentContainerStyle={styles.container}>
        <VistaFade style={styles.hero}>
          <BannerEvento uri={evento.bannerUrl} tipo={evento.tipo} tamanhoIcone={34} style={styles.banner} />
          <Text style={[tipografia.h2, styles.title]}>{evento.titulo}</Text>
          <View style={styles.badges}>
            <Selo label={ROTULO_TIPO[evento.tipo] ?? 'Evento'} tone="neutral" />
            <Selo label={formatarPreco(evento.preco)} tone="primary" />
            {evento.visibilidade === 'KAMONES' ? <Selo label="Só Kamones" tone="neutral" /> : null}
            {evento.aprovacao ? <Selo label="Inscrição com aprovação" tone="neutral" /> : null}
          </View>
        </VistaFade>

        <VistaFade delay={60}>
          {evento.cancelado ? (
            <Cartao style={[styles.bloco, styles.destaque]}>
              <Text style={tipografia.subtitle}>Evento cancelado</Text>
              {evento.motivoCancelamento ? <Text style={[tipografia.bodySmall, { color: cores.textSecondary }]}>{evento.motivoCancelamento}</Text> : null}
            </Cartao>
          ) : null}

          <Cartao style={styles.bloco}>
            <Linha cores={cores} styles={styles} icone="calendar" texto={quandoEmLuanda(evento.dataMs) + (evento.fimMs ? ` – ${quandoEmLuanda(evento.fimMs).split(' às ')[1]}` : '')} />
            <Linha cores={cores} styles={styles} icone="map-pin" texto={evento.local} />
            {evento.distanciaKm ? <Linha cores={cores} styles={styles} icone="activity" texto={`${String(evento.distanciaKm).replace('.', ',')} km`} /> : null}
            <Linha cores={cores} styles={styles} icone="users" texto={`${evento.participantes} de ${evento.capacidade} vagas ocupadas${evento.cancelado ? '' : vagas === 0 ? ' · cheio' : ` · ${vagas} livres`}`} />
            <Linha cores={cores} styles={styles} icone="user" texto={`Organizado por ${evento.organizador}`} />
            {evento.matangaId ? (
              <Linha cores={cores} styles={styles} icone="flag" ultima texto={`Matanga ${evento.matangaNome ?? ''}`.trim()} aoTocar={() => navigation.navigate(ROTAS.DETALHE_CLUBE, { id: evento.matangaId })} />
            ) : null}
          </Cartao>

          {estadoTexto ? (
            <Cartao style={[styles.bloco, styles.destaque]}>
              <View style={styles.estadoLinha}>
                <Icone name={evento.presente ? 'check-circle' : 'clock'} size={20} color={cores.primaryText} />
                <Text style={[tipografia.subtitle, { marginLeft: espacamento.sm, flex: 1 }]}>{estadoTexto}</Text>
              </View>
            </Cartao>
          ) : null}

          {evento.descricao ? (
            <Cartao style={styles.bloco}>
              <Text style={[tipografia.subtitle, { marginBottom: espacamento.xs }]}>Sobre o evento</Text>
              <Text style={[tipografia.body, { color: cores.textSecondary }]}>{evento.descricao}</Text>
            </Cartao>
          ) : null}
          {evento.regulamento.map(r => (
            <Cartao key={r.titulo} style={styles.bloco}>
              <Text style={[tipografia.subtitle, { marginBottom: espacamento.xs }]}>{r.titulo}</Text>
              <Text style={[tipografia.body, { color: cores.textSecondary }]}>{r.texto}</Text>
            </Cartao>
          ))}

          {accao === 'INSCREVER' ? <Botao title="Inscrever-me (grátis)" loading={aTrabalhar} onPress={inscrever} /> : null}
          {accao === 'INSCREVER_PAGO' ? (
            <>
              <Botao title={`Inscrever-me · ${formatarPreco(evento.preco)}`} onPress={irParaPagamento} />
              <Text style={[tipografia.bodySmall, styles.nota]}>A vaga fica reservada enquanto pagas. Só ficas inscrito depois de o pagamento ser confirmado.</Text>
            </>
          ) : null}
          {accao === 'INSCRICOES_FECHADAS' ? <Text style={[tipografia.bodySmall, styles.nota]}>As inscrições pagas já fecharam (fecham 1 hora antes do início).</Text> : null}
          {accao === 'PAGAR' ? (
            <>
              <Text style={[tipografia.bodySmall, styles.nota]}>
                A tua vaga está reservada{evento.pagarAteMs ? ` até ${formatarDataHora(new Date(evento.pagarAteMs).toISOString())}` : ''}. Se não pagares a tempo, é libertada.
              </Text>
              <Botao title="Continuar pagamento" onPress={continuarPagamento} />
              <Botao title="Cancelar inscrição" variant="secondary" loading={aTrabalhar} onPress={cancelarInscr} style={{ marginTop: espacamento.sm }} />
            </>
          ) : null}
          {accao === 'INSCRITO_PAGO' ? (
            <>
              {podePedirReembolsoEvento(evento) ? (
                <Botao title="Cancelar e pedir reembolso" variant="secondary" onPress={continuarPagamento} />
              ) : (
                <Text style={[tipografia.bodySmall, styles.nota]}>Já não é possível pedir reembolso (faltam menos de 24 horas para o início). Fala com o organizador se não puderes ir.</Text>
              )}
            </>
          ) : null}
          {accao === 'PEDIR_INSCRICAO' ? <Botao title="Pedir inscrição" loading={aTrabalhar} onPress={inscrever} /> : null}
          {accao === 'LISTA_CHEIA' ? <Botao title="Evento cheio" disabled onPress={() => {}} /> : null}
          {accao === 'TERMINADO' ? <Text style={[tipografia.bodySmall, styles.nota]}>Este evento já terminou.</Text> : null}
          {accao === 'AGUARDAR_APROVACAO' ? (
            <>
              <Text style={[tipografia.bodySmall, styles.nota]}>O organizador ainda não aprovou a tua inscrição. A vaga fica reservada.</Text>
              <Botao title="Cancelar inscrição" variant="secondary" loading={aTrabalhar} onPress={cancelarInscr} />
            </>
          ) : null}
          {accao === 'CHECKIN' ? (
            <>
              <Botao title="Confirmar presença" icon={<Icone name="map-pin" size={16} color={cores.textOnPrimary} />} onPress={() => navigation.navigate(ROTAS.CHECKIN_EVENTO, { id })} />
              {evento.preco > 0 ? null : <Botao title="Cancelar inscrição" variant="secondary" loading={aTrabalhar} onPress={cancelarInscr} style={{ marginTop: espacamento.sm }} />}
            </>
          ) : null}
          {accao === 'CANCELAR_INSCRICAO' ? <Botao title="Cancelar inscrição" variant="secondary" loading={aTrabalhar} onPress={cancelarInscr} /> : null}
          {accao === 'GERIR' ? (
            <>
              <Botao title={`Inscritos e presenças (${evento.participantes})`} icon={<Icone name="users" size={16} color={cores.textOnPrimary} />} onPress={() => navigation.navigate(ROTAS.LISTA_INSCRITOS, { id })} />
              {evento.numPendentes ? (
                <Text style={[tipografia.bodySmall, styles.nota]}>
                  {evento.preco > 0 ? `${evento.numPendentes} vaga(s) reservada(s) a aguardar pagamento.` : `${evento.numPendentes} inscrição(ões) a aguardar a tua aprovação.`}
                </Text>
              ) : null}
              {receita ? (
                <Cartao style={[styles.bloco, { marginTop: espacamento.md }]}>
                  <Text style={[tipografia.subtitle, { marginBottom: espacamento.sm }]}>Receita do evento</Text>
                  {receita.linhas.map(l => (
                    <View key={l.rotulo} style={styles.linhaReceita}>
                      <Text style={[tipografia.bodySmall, { color: cores.textSecondary, flex: 1 }]}>{l.rotulo}</Text>
                      <Text style={l.destaque ? tipografia.subtitle : tipografia.bodySmall}>{l.valor}</Text>
                    </View>
                  ))}
                  <Text style={[tipografia.caption, { color: cores.textMuted, marginTop: espacamento.sm }]}>{receita.repasseTexto}</Text>
                </Cartao>
              ) : null}
            </>
          ) : null}
        </VistaFade>
      </ScrollView>
    </View>
  );
}

function Linha({ cores, styles, icone, texto, ultima = false, aoTocar }) {
  return (
    <View style={[styles.linha, ultima && { marginBottom: 0 }]}>
      <Icone name={icone} size={16} color={cores.textSecondary} />
      <Text style={[tipografia.bodySmall, styles.linhaTexto, aoTocar && { color: cores.primaryText }]} onPress={aoTocar}>{texto}</Text>
    </View>
  );
}

const criarEstilos = (cores) => StyleSheet.create({
  container: { paddingHorizontal: espacamento.lg, paddingTop: espacamento.lg, paddingBottom: espacamento.xxxl },
  hero: { alignItems: 'center', marginBottom: espacamento.lg },
  banner: { width: '100%', aspectRatio: 16 / 9, borderRadius: raio.lg, marginBottom: espacamento.md },
  title: { textAlign: 'center', marginBottom: espacamento.sm },
  badges: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: espacamento.xs },
  bloco: { marginBottom: espacamento.md },
  destaque: { backgroundColor: cores.primarySoft },
  estadoLinha: { flexDirection: 'row', alignItems: 'center' },
  linha: { flexDirection: 'row', alignItems: 'center', marginBottom: espacamento.xs },
  linhaReceita: { flexDirection: 'row', alignItems: 'center', marginBottom: espacamento.xs },
  linhaTexto: { color: cores.textSecondary, marginLeft: espacamento.sm, flex: 1 },
  nota: { color: cores.textMuted, textAlign: 'center', marginVertical: espacamento.sm },
});
