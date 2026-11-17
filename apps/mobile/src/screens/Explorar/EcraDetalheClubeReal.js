import React, { useCallback, useMemo, useState } from 'react';
import { View, StyleSheet, ScrollView, Share } from 'react-native';
import Clipboard from '@react-native-clipboard/clipboard';
import { useFocusEffect } from '@react-navigation/native';
import {
  Texto as Text, Cabecalho, Cartao, Botao, BotaoIcone, Icone, Selo, VistaFade, EstadoVazio, BannerEvento, MenuOpcoes, FolhaDenunciar,
} from '../../components';
import { espacamento, tipografia, raio } from '../../theme';
import { useTema } from '../../context/ContextoTema';
import { useAutenticacao } from '../../context/ContextoAutenticacao';
import { ROTAS } from '../../navigation/rotas';
import { ROTULO_TIPO } from '../../utils/clubes';
import {
  accaoPrincipalMatanga, accoesSobreKamone, PAPEL_KAMONE, podeGerir, ROTULO_PAPEL, rotuloKamonesDe,
} from '../../utils/comunidade';
import { quandoEmLuanda } from '../../utils/comunidade';
import {
  aceitarConvite, aceitarPedidoDeEntrada, cancelarPedidoDeEntrada, definirPapelDoKamone, denunciarMatanga, eliminarMatanga, entrarNaMatanga,
  listarEventosDaMatanga, listarKamones, listarPedidosDaMatanga, obterCodigoDaMatanga, obterMatanga, recusarConvite, recusarPedidoDeEntrada,
  removerKamoneDaMatanga, renovarCodigoDaMatanga, sairDaMatanga, transferirPosseDaMatanga,
} from '../../services/firebase';
import { LinhaPessoa, confirmar, useAccao } from './componentesComunidade';

const MAX_KAMONES_VISIVEIS = 50;

/**
 * Detalhe da Matanga (conta real). O botão principal depende de quem és (Dono / Administrador / Kamone / convidado /
 * visitante) e de a Matanga ser aberta ou só por convite. A lista de Kamones, o código e os eventos só para Kamones
 * só aparecem a quem é Kamone: ao sair, tudo isto deixa de se ver (as regras do servidor cortam o acesso na hora).
 */
export default function EcraDetalheClubeReal({ navigation, route }) {
  const { cores } = useTema();
  const styles = useMemo(() => criarEstilos(cores), [cores]);
  const { utilizador } = useAutenticacao();
  const uid = utilizador?.id;
  const { id } = route.params ?? {};
  const { aTrabalhar, executar } = useAccao();

  const [estado, setEstado] = useState({ carregando: true, matanga: null });
  const [kamones, setKamones] = useState([]);
  const [pedidos, setPedidos] = useState([]);
  const [eventos, setEventos] = useState([]);
  const [codigo, setCodigo] = useState(null);
  const [copiado, setCopiado] = useState(false);
  const [menuGeral, setMenuGeral] = useState(false);
  const [denunciaAberta, setDenunciaAberta] = useState(false);
  const [kamoneAlvo, setKamoneAlvo] = useState(null);

  const carregar = useCallback(async () => {
    try {
      const m = await obterMatanga(uid, id);
      setEstado({ carregando: false, matanga: m });
      if (!m) return;
      const souKamone = m.aMembro;
      const [evs, lista, cod, ped] = await Promise.all([
        listarEventosDaMatanga(uid, id, { souKamone }).catch(() => []),
        souKamone ? listarKamones(id, { tamanho: MAX_KAMONES_VISIVEIS }).then(r => r.itens).catch(() => []) : [],
        souKamone ? obterCodigoDaMatanga(id).catch(() => null) : null,
        podeGerir(m.papel) ? listarPedidosDaMatanga(id).catch(() => []) : [],
      ]);
      setEventos(evs.filter(e => !e.cancelado));
      setKamones(lista);
      setCodigo(cod);
      setPedidos(ped);
    } catch {
      setEstado({ carregando: false, matanga: null });
    }
  }, [uid, id]);

  useFocusEffect(useCallback(() => { carregar(); }, [carregar]));

  const { matanga } = estado;
  if (!matanga) {
    return (
      <View style={{ flex: 1, backgroundColor: cores.background }}>
        <Cabecalho title="Matanga" onBack={() => navigation.goBack()} />
        {estado.carregando
          ? <Text style={[tipografia.bodySmall, styles.nota]}>A carregar…</Text>
          : <EstadoVazio icon="users" title="Matanga indisponível" description="Esta Matanga já não está disponível." />}
      </View>
    );
  }

  const accao = accaoPrincipalMatanga(matanga);
  const gestor = podeGerir(matanga.papel);
  const dono = matanga.papel === PAPEL_KAMONE.DONO;

  const refrescar = () => carregar();
  const entrar = () => executar(() => entrarNaMatanga(id), { erro: 'Não foi possível entrar', aoConcluir: refrescar });
  const sair = () => confirmar('Sair da Matanga', 'Vais deixar de ver os Kamones, o código e os eventos só para Kamones desta Matanga, e as tuas inscrições nesses eventos serão canceladas.', 'Sair', () =>
    executar(() => sairDaMatanga(id), { erro: 'Não foi possível sair', aoConcluir: () => navigation.goBack() }));
  const cancelarPedido = () => executar(() => cancelarPedidoDeEntrada(id), { erro: 'Não foi possível cancelar', aoConcluir: refrescar });
  const aceitar = () => executar(() => aceitarConvite(id), { erro: 'Não foi possível aceitar', aoConcluir: refrescar });
  const recusar = () => executar(() => recusarConvite(id), { erro: 'Não foi possível recusar', aoConcluir: refrescar });
  const decidirPedido = (p, aceitarPedido) => executar(
    () => (aceitarPedido ? aceitarPedidoDeEntrada(id, p.id) : recusarPedidoDeEntrada(id, p.id)),
    { erro: 'Não foi possível decidir o pedido', aoConcluir: refrescar },
  );
  const copiar = () => { Clipboard.setString(codigo); setCopiado(true); setTimeout(() => setCopiado(false), 1500); };
  const partilharCodigo = () => Share.share({ message: `Junta-te à Matanga "${matanga.nome}" na Deeko e torna-te Kamone! Usa o código: ${codigo}` }).catch(() => {});
  const novoCodigo = () => confirmar('Gerar novo código', 'O código actual deixa de funcionar. Quem já é Kamone não é afectado.', 'Gerar', () =>
    executar(() => renovarCodigoDaMatanga(id), { erro: 'Não foi possível gerar o código', aoConcluir: r => setCodigo(r.codigo) }));
  const eliminar = () => confirmar('Eliminar Matanga', 'Os Kamones perdem o acesso, os eventos só para Kamones são cancelados e isto não se pode desfazer.', 'Eliminar', () =>
    executar(() => eliminarMatanga(id), { erro: 'Não foi possível eliminar', aoConcluir: () => navigation.goBack() }));

  const opcoesKamone = kamoneAlvo ? (() => {
    const a = accoesSobreKamone(matanga.papel, kamoneAlvo, uid);
    return [
      a.promover && { icon: 'shield', label: 'Nomear administrador', onPress: () => executar(() => definirPapelDoKamone(id, kamoneAlvo.id, 'ADMIN'), { erro: 'Não foi possível nomear', aoConcluir: refrescar }) },
      a.despromover && { icon: 'user', label: 'Retirar de administrador', onPress: () => executar(() => definirPapelDoKamone(id, kamoneAlvo.id, 'MEMBRO'), { erro: 'Não foi possível alterar', aoConcluir: refrescar }) },
      a.transferir && { icon: 'key', label: 'Passar a posse da Matanga', onPress: () => confirmar('Passar a posse', `${kamoneAlvo.nome} passa a ser o dono e tu ficas administrador.`, 'Passar a posse', () => executar(() => transferirPosseDaMatanga(id, kamoneAlvo.id), { erro: 'Não foi possível passar a posse', aoConcluir: refrescar })) },
      a.remover && { icon: 'user-minus', label: 'Remover da Matanga', perigo: true, onPress: () => confirmar('Remover Kamone', `Remover ${kamoneAlvo.nome} da Matanga?`, 'Remover', () => executar(() => removerKamoneDaMatanga(id, kamoneAlvo.id), { erro: 'Não foi possível remover', aoConcluir: refrescar })) },
    ].filter(Boolean);
  })() : [];

  const opcoesGeral = [
    gestor && { icon: 'edit-2', label: 'Editar Matanga', onPress: () => navigation.navigate(ROTAS.CRIAR_CLUBE, { id }) },
    gestor && { icon: 'calendar', label: 'Criar evento da Matanga', onPress: () => navigation.navigate(ROTAS.CRIAR_EVENTO, { matangaId: id, matangaNome: matanga.nome }) },
    gestor && codigo && { icon: 'refresh-cw', label: 'Gerar novo código', onPress: novoCodigo },
    !dono && { icon: 'flag', label: 'Denunciar Matanga', perigo: true, onPress: () => setDenunciaAberta(true) },
    dono && { icon: 'trash-2', label: 'Eliminar Matanga', perigo: true, onPress: eliminar },
  ].filter(Boolean);

  return (
    <View style={{ flex: 1, backgroundColor: cores.background }}>
      <Cabecalho
        title="Matanga"
        onBack={() => navigation.goBack()}
        right={opcoesGeral.length ? <BotaoIcone name="more-horizontal" onPress={() => setMenuGeral(true)} accessibilityLabel="Mais opções" /> : null}
      />
      <MenuOpcoes visivel={menuGeral} onFechar={() => setMenuGeral(false)} opcoes={opcoesGeral} titulo={matanga.nome} />
      <MenuOpcoes visivel={!!kamoneAlvo} onFechar={() => setKamoneAlvo(null)} opcoes={opcoesKamone} titulo={kamoneAlvo?.nome} />
      <FolhaDenunciar
        visivel={denunciaAberta}
        onFechar={() => setDenunciaAberta(false)}
        titulo={`Denunciar ${matanga.nome}`}
        onEnviar={(motivo, detalhe) => denunciarMatanga({ matangaId: id, motivo, detalhe })}
      />
      <ScrollView contentContainerStyle={styles.container}>
        <VistaFade style={styles.hero}>
          <BannerEvento uri={matanga.capaUri} tipo={matanga.tipo} tamanhoIcone={34} style={styles.banner} />
          <Text style={[tipografia.h2, styles.title]}>{matanga.nome}</Text>
          <View style={styles.badgesRow}>
            <Selo label={rotuloKamonesDe(matanga.membros)} tone="neutral" />
            <Selo label={matanga.privada ? 'Só por convite' : 'Aberta a todos'} tone="neutral" />
            {matanga.emRevisao ? <Selo label="Em revisão" tone="neutral" /> : null}
          </View>
        </VistaFade>

        <VistaFade delay={60}>
          <Cartao style={{ marginBottom: espacamento.md }}>
            <LinhaInfo styles={styles} cores={cores} icone="activity" texto={ROTULO_TIPO[matanga.tipo] ?? 'Actividade'} />
            {matanga.local ? <LinhaInfo styles={styles} cores={cores} icone="map-pin" texto={matanga.local} /> : null}
            {matanga.donoNome ? <LinhaInfo styles={styles} cores={cores} icone="user" texto={`Dono: ${matanga.donoNome}`} /> : null}
            <LinhaInfo styles={styles} cores={cores} ultima icone={matanga.privada ? 'lock' : 'users'}
              texto={matanga.privada ? 'Só entra quem for convidado, tiver o código ou for aceite pelos administradores' : 'Qualquer pessoa pode juntar-se como Kamone'} />
          </Cartao>

          {matanga.emRevisao ? (
            <Cartao style={[{ marginBottom: espacamento.md }, styles.estadoCartao]}>
              <Text style={tipografia.subtitle}>Matanga em revisão</Text>
              <Text style={[tipografia.bodySmall, { color: cores.textSecondary }]}>
                Recebeu denúncias e está escondida para quem não é Kamone até a equipa decidir.
              </Text>
            </Cartao>
          ) : null}

          {matanga.aMembro ? (
            <Cartao style={[{ marginBottom: espacamento.md }, styles.estadoCartao]}>
              <View style={styles.estadoLinha}>
                <Icone name="check-circle" size={20} color={cores.primaryText} />
                <View style={styles.estadoTextos}>
                  <Text style={tipografia.subtitle}>{matanga.papel === PAPEL_KAMONE.MEMBRO ? 'És Kamone desta Matanga' : `És ${ROTULO_PAPEL[matanga.papel].toLowerCase()} desta Matanga`}</Text>
                  <Text style={[tipografia.bodySmall, { color: cores.textSecondary }]}>Treina em grupo e convida mais Kamones para a malta crescer.</Text>
                </View>
              </View>
            </Cartao>
          ) : null}

          {accao === 'ACEITAR_CONVITE' ? (
            <Cartao style={[{ marginBottom: espacamento.md }, styles.estadoCartao]}>
              <Text style={tipografia.subtitle}>{matanga.conviteDe ? `${matanga.conviteDe} convidou-te` : 'Foste convidado'}</Text>
              <View style={styles.botoesLinha}>
                <Botao title="Aceitar" onPress={aceitar} loading={aTrabalhar} style={{ flex: 1 }} />
                <Botao title="Recusar" variant="secondary" onPress={recusar} disabled={aTrabalhar} style={{ flex: 1 }} />
              </View>
            </Cartao>
          ) : null}

          {matanga.descricao ? (
            <Cartao style={{ marginBottom: espacamento.md }}>
              <Text style={[tipografia.subtitle, { marginBottom: espacamento.xs }]}>Sobre a Matanga</Text>
              <Text style={[tipografia.body, { color: cores.textSecondary }]}>{matanga.descricao}</Text>
            </Cartao>
          ) : null}

          {gestor && pedidos.length ? (
            <Cartao style={{ marginBottom: espacamento.md }}>
              <Text style={[tipografia.subtitle, { marginBottom: espacamento.xs }]}>{`Pedidos de entrada (${pedidos.length})`}</Text>
              {pedidos.map(p => (
                <LinhaPessoa key={p.id} nome={p.nome} avatarUrl={p.avatarUrl} subtitulo="Quer entrar na Matanga">
                  <View style={styles.pedidoBotoes}>
                    <BotaoIcone name="check" onPress={() => decidirPedido(p, true)} accessibilityLabel={`Aceitar ${p.nome}`} />
                    <BotaoIcone name="x" onPress={() => decidirPedido(p, false)} accessibilityLabel={`Recusar ${p.nome}`} />
                  </View>
                </LinhaPessoa>
              ))}
            </Cartao>
          ) : null}

          {eventos.length ? (
            <Cartao style={{ marginBottom: espacamento.md }}>
              <Text style={[tipografia.subtitle, { marginBottom: espacamento.xs }]}>Eventos da Matanga</Text>
              {eventos.slice(0, 5).map(e => (
                <LinhaPessoa key={e.id} nome={e.titulo} avatarUrl={e.bannerUrl} subtitulo={`${quandoEmLuanda(e.dataMs)} · ${e.local}`}
                  selo={e.visibilidade === 'KAMONES' ? 'Só Kamones' : null} onPress={() => navigation.navigate(ROTAS.DETALHE_EVENTO, { id: e.id })} />
              ))}
            </Cartao>
          ) : null}

          {matanga.aMembro ? (
            <Cartao style={{ marginBottom: espacamento.lg }}>
              <Text style={[tipografia.subtitle, { marginBottom: espacamento.sm }]}>{`Kamones (${kamones.length}${matanga.membros > kamones.length ? ` de ${matanga.membros}` : ''})`}</Text>
              {kamones.map(k => (
                <LinhaPessoa
                  key={k.id}
                  nome={k.nome}
                  avatarUrl={k.avatarUrl}
                  selo={k.papel !== PAPEL_KAMONE.MEMBRO ? ROTULO_PAPEL[k.papel] : null}
                  tomSelo="primary"
                  subtitulo={k.id === uid ? 'Tu' : null}
                  onPress={() => {
                    if (Object.values(accoesSobreKamone(matanga.papel, k, uid)).some(Boolean)) setKamoneAlvo(k);
                    else if (k.id !== uid) navigation.navigate(ROTAS.PERFIL_UTILIZADOR, { id: k.id });
                  }}
                />
              ))}
              {codigo ? (
                <View style={styles.codigoLinha}>
                  <View style={{ flex: 1 }}>
                    <Text style={[tipografia.caption, { color: cores.textSecondary }]}>CÓDIGO DA MATANGA</Text>
                    <Text style={styles.codigo}>{codigo}</Text>
                  </View>
                  <BotaoIcone name={copiado ? 'check' : 'copy'} onPress={copiar} accessibilityLabel="Copiar código" />
                  <BotaoIcone name="share-2" onPress={partilharCodigo} accessibilityLabel="Partilhar código" />
                </View>
              ) : null}
            </Cartao>
          ) : null}

          {matanga.aMembro && matanga.estado === 'ACTIVA' ? (
            <Botao title="Convidar Kamones" icon={<Icone name="user-plus" size={16} color={cores.textOnPrimary} />}
              onPress={() => navigation.navigate(ROTAS.CONVIDAR_KAMONES, { id })} />
          ) : null}
          {accao === 'ENTRAR' ? <Botao title="Juntar-me à Matanga" loading={aTrabalhar} onPress={entrar} /> : null}
          {accao === 'PEDIR_ENTRADA' ? <Botao title="Pedir para entrar" loading={aTrabalhar} onPress={entrar} /> : null}
          {accao === 'CANCELAR_PEDIDO' ? (
            <>
              <Text style={[tipografia.bodySmall, styles.nota]}>Pedido enviado. Os administradores vão decidir.</Text>
              <Botao title="Cancelar pedido" variant="secondary" loading={aTrabalhar} onPress={cancelarPedido} />
            </>
          ) : null}
          {accao === 'SAIR' ? <Botao title="Sair da Matanga" variant="secondary" loading={aTrabalhar} onPress={sair} style={{ marginTop: espacamento.sm }} /> : null}
          {dono ? <Text style={[tipografia.caption, styles.nota]}>O dono não sai: passa a posse a outro Kamone (toca nele na lista) ou elimina a Matanga.</Text> : null}
        </VistaFade>
      </ScrollView>
    </View>
  );
}

function LinhaInfo({ styles, cores, icone, texto, ultima = false }) {
  return (
    <View style={[styles.infoRow, ultima && { marginBottom: 0 }]}>
      <Icone name={icone} size={16} color={cores.textSecondary} />
      <Text style={[tipografia.bodySmall, styles.infoText]}>{texto}</Text>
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
  botoesLinha: { flexDirection: 'row', gap: espacamento.sm, marginTop: espacamento.sm },
  pedidoBotoes: { flexDirection: 'row', gap: espacamento.xs },
  codigoLinha: { flexDirection: 'row', alignItems: 'center', marginTop: espacamento.md, paddingTop: espacamento.md, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: cores.border },
  codigo: { ...tipografia.h3, letterSpacing: 1.5, marginTop: 2 },
  nota: { color: cores.textMuted, textAlign: 'center', marginVertical: espacamento.sm },
});
