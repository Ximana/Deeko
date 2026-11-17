import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { View, ScrollView, Image, Pressable, Alert, ActivityIndicator, useWindowDimensions } from 'react-native';
import { Texto as Text, Avatar, Icone, CabecalhoMarca, VistaFade, MenuOpcoes, FolhaDenunciar, EstadoVazio, Botao } from '../../components';
import { espacamento, tipografia } from '../../theme';
import { useTema } from '../../context/ContextoTema';
import { useAutenticacao } from '../../context/ContextoAutenticacao';
import { usePublicacoes } from '../../context/ContextoPublicacoes';
import { ROTAS } from '../../navigation/rotas';
import { obterNivel } from '../../utils/niveis';
import useListaPaginada from '../../utils/useListaPaginada';
import {
  obterPerfilPublico, obterRelacao, publicacoesDe, enviarPedidoAmizade, aceitarPedidoAmizade, cancelarPedidoAmizade, removerAmigo,
  seguirUtilizador, deixarDeSeguirUtilizador, bloquearUtilizador, desbloquearUtilizador, denunciar, recusarPedidoAmizade,
} from '../../services/firebase/social';
import { RELACAO, botaoAmizade, formatarMarca, formatarRitmoMedio, horasActivas, linhasDeMarcas, mensagemDoErro } from '../../utils/social';
import { criarEstilos, COLUNAS_FOTOS, SEPARADOR_FOTOS, TAMANHO_AVATAR } from './estilosPerfilUtilizador';

const SEPARADORES = ['Actividades', 'Estatísticas', 'Segmentos', 'Melhores marcas'];

/**
 * Perfil público REAL (Fase 7): `perfisPublicos/{uid}` (nome, foto, contadores, estatísticas e melhores marcas
 * calculadas pelo servidor) + as publicações que podes ver + a tua relação com a pessoa.
 *
 *  - Bloqueio (em qualquer sentido) ou conta inexistente: "Perfil indisponível" (as regras recusam a leitura).
 *  - Perfil privado e não és amigo: só nome e foto.
 *  - Quem não é amigo vê só as publicações PUBLICAS (as regras exigem esse filtro na consulta).
 */
export default function PerfilUtilizadorReal({ navigation, uidPerfil }) {
  const { cores } = useTema();
  const styles = useMemo(() => criarEstilos(cores), [cores]);
  const { width: larguraEcra } = useWindowDimensions();
  const { utilizador: eu } = useAutenticacao();
  const { registarBloqueio, registarDesbloqueio } = usePublicacoes();
  const meuUid = eu?.id;
  const eProprio = !uidPerfil || uidPerfil === meuUid;
  const uid = eProprio ? meuUid : uidPerfil;

  const [perfil, setPerfil] = useState(undefined); // undefined = a carregar, null = indisponível
  const [rel, setRel] = useState({ relacao: RELACAO.NENHUMA, segue: false, bloqueei: false });
  const [aTratar, setATratar] = useState(false);
  const [separador, setSeparador] = useState(null);
  const [menuAberto, setMenuAberto] = useState(false);
  const [denunciaAberta, setDenunciaAberta] = useState(false);

  const carregar = useCallback(async () => {
    setPerfil(undefined);
    try {
      const [p, r] = await Promise.all([obterPerfilPublico(uid), eProprio ? null : obterRelacao(meuUid, uid)]);
      if (r) setRel(r);
      setPerfil(p);
    } catch {
      setPerfil(null);
    }
  }, [uid, meuUid, eProprio]);
  useEffect(() => { if (uid) carregar(); }, [uid, carregar]);

  const eAmigo = rel.relacao === RELACAO.AMIGO;
  const veConteudo = !!perfil && (eProprio || eAmigo || perfil.perfilPublico);
  const publicacoes = useListaPaginada(
    ({ cursor }) => publicacoesDe(uid, meuUid, { apenasPublicas: !eProprio && !eAmigo, cursor, tamanho: 12 }),
    [uid, meuUid, eProprio, eAmigo],
    veConteudo && !rel.bloqueei,
  );

  const actividades = useMemo(() => publicacoes.itens.map(i => i.publicacao).filter(p => p.tipoPublicacao === 'ACTIVIDADE'), [publicacoes.itens]);
  const fotos = useMemo(
    () => publicacoes.itens.map(i => i.publicacao).flatMap(p => p.midia.map(m => ({ id: m.id, uri: m.uri, video: m.tipo === 'video', publicacaoId: p.id }))),
    [publicacoes.itens],
  );

  const larguraFoto = Math.floor((larguraEcra - SEPARADOR_FOTOS * (COLUNAS_FOTOS - 1)) / COLUNAS_FOTOS);
  const alturaFoto = Math.round(larguraFoto * 1.5);
  const abrirPublicacao = id => navigation.navigate(ROTAS.PUBLICACAO, { id });

  // ------------------------------------------------------------------ acções
  const executar = async (fn, aposSucesso) => {
    setATratar(true);
    try {
      await fn();
      aposSucesso?.();
    } catch (erro) {
      Alert.alert('Não foi possível concluir', mensagemDoErro(erro));
    } finally {
      setATratar(false);
    }
  };

  const accaoAmizade = () => {
    const { acao } = botaoAmizade(rel.relacao);
    if (acao === 'ENVIAR') {
      executar(() => enviarPedidoAmizade(uid), () => carregar());
    } else if (acao === 'CANCELAR') {
      executar(() => cancelarPedidoAmizade(uid), () => setRel(r => ({ ...r, relacao: RELACAO.NENHUMA })));
    } else if (acao === 'ACEITAR') {
      executar(() => aceitarPedidoAmizade(uid), () => carregar());
    } else {
      Alert.alert('Remover amigo', `Deixas de ser amigo de ${perfil.nome}. Tens a certeza?`, [
        { text: 'Cancelar', style: 'cancel' },
        { text: 'Remover', style: 'destructive', onPress: () => executar(() => removerAmigo(uid), () => carregar()) },
      ]);
    }
  };

  const alternarSeguir = () => {
    if (!rel.segue) {
      executar(() => seguirUtilizador(uid), () => { setRel(r => ({ ...r, segue: true })); setPerfil(p => ({ ...p, numSeguidores: p.numSeguidores + 1 })); });
      return;
    }
    Alert.alert('Deixar de seguir', `Deixas de seguir o progresso de ${perfil.nome}. Tens a certeza?`, [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Deixar de seguir', style: 'destructive', onPress: () => executar(() => deixarDeSeguirUtilizador(uid), () => { setRel(r => ({ ...r, segue: false })); setPerfil(p => ({ ...p, numSeguidores: Math.max(0, p.numSeguidores - 1) })); }) },
    ]);
  };

  const bloquear = () =>
    Alert.alert('Bloquear', `${perfil.nome} deixa de poder ver o teu perfil e as tuas publicações, e tu deixas de ver as dele. Se forem amigos, a amizade termina.`, [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Bloquear',
        style: 'destructive',
        onPress: () => executar(() => bloquearUtilizador(uid), () => {
          registarBloqueio(uid);
          Alert.alert('Bloqueado', `${perfil.nome} foi bloqueado.`);
          navigation.goBack();
        }),
      },
    ]);

  const desbloquear = () => executar(() => desbloquearUtilizador(uid), () => { registarDesbloqueio(uid); carregar(); });

  const opcoesMenu = eProprio ? [] : [
    ...(eAmigo ? [{ icon: 'user-minus', label: 'Remover amigo', onPress: accaoAmizade, perigo: true }] : []),
    { icon: 'flag', label: 'Denunciar', onPress: () => setDenunciaAberta(true), perigo: true },
    rel.bloqueei ? { icon: 'unlock', label: 'Desbloquear', onPress: desbloquear } : { icon: 'slash', label: 'Bloquear', onPress: bloquear, perigo: true },
  ];

  const abrirRoda = () => {
    if (eProprio) navigation.navigate(ROTAS.TAB_PERFIL, { screen: ROTAS.DEFINICOES });
    else setMenuAberto(true);
  };

  const cabecalho = (
    <CabecalhoMarca
      navigation={navigation}
      accaoDireita={
        <Pressable onPress={abrirRoda} hitSlop={10} accessibilityRole="button" accessibilityLabel={eProprio ? 'Definições' : 'Mais opções'}>
          <Icone name={eProprio ? 'settings' : 'more-horizontal'} size={24} color={cores.textPrimary} />
        </Pressable>
      }
    />
  );

  if (perfil === undefined) {
    return (
      <View style={{ flex: 1, backgroundColor: cores.background }}>
        {cabecalho}
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}><ActivityIndicator color={cores.primaryText} /></View>
      </View>
    );
  }

  if (perfil === null) {
    return (
      <View style={{ flex: 1, backgroundColor: cores.background }}>
        {cabecalho}
        <EstadoVazio
          icon="users"
          title="Perfil indisponível"
          description="Este perfil não existe ou já não está disponível para ti."
          action={<Botao title="Voltar" variant="secondary" fullWidth={false} onPress={() => navigation.goBack()} />}
        />
      </View>
    );
  }

  const nivelNome = obterNivel(perfil.estatisticas.kmTotais).nome;
  const local = [perfil.cidade, perfil.pais].filter(Boolean).join(', ') || 'Angola';
  const botao = botaoAmizade(rel.relacao);

  return (
    <View style={{ flex: 1, backgroundColor: cores.background }}>
      {cabecalho}
      <View style={styles.linhaSeparadora} />
      <MenuOpcoes visivel={menuAberto} onFechar={() => setMenuAberto(false)} opcoes={opcoesMenu} titulo={perfil.nome} />
      <FolhaDenunciar
        visivel={denunciaAberta}
        onFechar={() => setDenunciaAberta(false)}
        titulo={`Denunciar ${perfil.nome}`}
        onEnviar={(motivo, detalhe) => denunciar({ alvoTipo: 'UTILIZADOR', alvoId: uid, motivo, detalhe })}
      />

      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: espacamento.xxxl }}>
        <VistaFade style={styles.identificacao}>
          {/* Mesmo padrão do cabeçalho de uma publicação: foto e texto lado a lado, centrados na vertical. */}
          <View style={styles.cabecalhoPerfil}>
            <Avatar nome={perfil.nome} uri={perfil.avatarUrl} size={TAMANHO_AVATAR} iconeSemFoto />
            <View style={styles.dados}>
              <View style={styles.nomeLinha}>
              <Text style={styles.nome} numberOfLines={2}>{perfil.nome}</Text>
              <View style={styles.selo}><Text style={styles.seloTexto} numberOfLines={1}>{nivelNome}</Text></View>
            </View>
            <Text style={styles.local}>{local}</Text>
            </View>
          </View>
          {veConteudo ? (
              <View style={styles.numeros}>
                {[
                  { valor: perfil.numAmigos, rotulo: 'Amigos', aoTocar: eProprio ? () => navigation.navigate(ROTAS.LISTA_AMIGOS) : null },
                  { valor: perfil.numSeguidores, rotulo: 'Seguidores', aoTocar: eProprio ? () => navigation.navigate(ROTAS.LISTA_SEGUIDORES, { modo: 'SEGUIDORES' }) : null },
                  { valor: perfil.numASeguir, rotulo: 'A seguir', aoTocar: eProprio ? () => navigation.navigate(ROTAS.LISTA_SEGUIDORES, { modo: 'A_SEGUIR' }) : null },
                  { valor: perfil.estatisticas.totalActividades, rotulo: 'Actividades' },
                ].map(n => (
                  <Pressable key={n.rotulo} disabled={!n.aoTocar} onPress={n.aoTocar} style={styles.numero} accessibilityRole={n.aoTocar ? 'button' : undefined}>
                    <Text style={styles.numeroValor}>{String(n.valor)}</Text>
                    <Text style={styles.numeroRotulo}>{n.rotulo}</Text>
                  </Pressable>
                ))}
              </View>
            ) : null}
          <View style={styles.accoes}>
              {eProprio ? (
                <>
                  <Pressable onPress={() => navigation.navigate(ROTAS.TAB_PERFIL, { screen: ROTAS.EDITAR_PERFIL })} style={styles.pilulaPequena} accessibilityRole="button" accessibilityLabel="Editar perfil">
                    <Text style={styles.pilulaPequenaTexto}>Editar</Text>
                  </Pressable>
                  <Pressable onPress={() => navigation.navigate(ROTAS.LISTA_AMIGOS)} style={styles.pilulaPequena} accessibilityRole="button" accessibilityLabel="Amigos">
                    <Text style={styles.pilulaPequenaTexto}>Amigos</Text>
                  </Pressable>
                </>
              ) : rel.bloqueei ? (
                <Pressable onPress={desbloquear} disabled={aTratar} style={styles.pilulaPequena} accessibilityRole="button" accessibilityLabel="Desbloquear">
                  <Text style={styles.pilulaPequenaTexto}>Desbloquear</Text>
                </Pressable>
              ) : (
                <>
                  <Pressable
                    onPress={accaoAmizade}
                    disabled={aTratar}
                    style={[styles.pilulaPequena, botao.cheio && styles.pilulaPequenaCheia, aTratar && { opacity: 0.5 }]}
                    accessibilityRole="button"
                    accessibilityLabel={botao.rotulo}>
                    <Text style={[styles.pilulaPequenaTexto, botao.cheio && { color: cores.textOnPrimary }]}>{botao.rotulo}</Text>
                  </Pressable>
                  {!eAmigo && perfil.perfilPublico ? (
                    <Pressable
                      onPress={alternarSeguir}
                      disabled={aTratar}
                      style={[styles.pilulaPequena, rel.segue && styles.pilulaPequenaCheia, aTratar && { opacity: 0.5 }]}
                      accessibilityRole="button"
                      accessibilityLabel={rel.segue ? 'A seguir' : 'Seguir'}>
                      <Text style={[styles.pilulaPequenaTexto, rel.segue && { color: cores.textOnPrimary }]}>{rel.segue ? 'A seguir' : 'Seguir'}</Text>
                    </Pressable>
                  ) : null}
                  {rel.relacao === RELACAO.PEDIDO_RECEBIDO ? (
                    <Pressable onPress={() => executar(() => recusarPedidoAmizade(uid), () => carregar())} disabled={aTratar} style={styles.pilulaPequena} accessibilityRole="button" accessibilityLabel="Recusar pedido">
                      <Text style={styles.pilulaPequenaTexto}>Recusar</Text>
                    </Pressable>
                  ) : null}
                </>
              )}
            </View>
        </VistaFade>

        {!veConteudo ? (
          <Text style={[tipografia.bodySmall, { color: cores.textSecondary, textAlign: 'center', padding: espacamento.xl }]}>
            Este perfil é privado. Torna-te amigo para veres as actividades.
          </Text>
        ) : (
          <>
            {fotos.length ? (
              <View style={styles.grelha}>
                {fotos.map(foto => (
                  <Pressable key={foto.id} onPress={() => abrirPublicacao(foto.publicacaoId)} style={{ width: larguraFoto, height: alturaFoto }} accessibilityRole="imagebutton">
                    {foto.video ? (
                      <View style={[styles.foto, { alignItems: 'center', justifyContent: 'center' }]}><Icone name="play-circle" size={26} color={cores.textMuted} /></View>
                    ) : (
                      <Image source={{ uri: foto.uri }} style={styles.foto} resizeMode="cover" />
                    )}
                    {foto.video ? <View style={styles.videoMarca}><Icone name="play" size={14} color={cores.white} /></View> : null}
                  </Pressable>
                ))}
              </View>
            ) : (
              <Text style={styles.semFotos}>{publicacoes.aCarregar ? 'A carregar…' : 'Ainda sem fotos.'}</Text>
            )}
            {!publicacoes.fim && publicacoes.itens.length > 0 ? (
              <Pressable onPress={publicacoes.maisAdiante} style={{ alignSelf: 'center', padding: espacamento.sm }} accessibilityRole="button" accessibilityLabel="Ver mais">
                <Text style={[tipografia.bodySmall, { color: cores.primaryText }]}>{publicacoes.aCarregar ? 'A carregar…' : 'Ver mais'}</Text>
              </Pressable>
            ) : null}
            <View style={styles.linhaSeparadora} />

            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.separadores}>
              {SEPARADORES.map(nome => (
                <Pressable
                  key={nome}
                  onPress={() => setSeparador(actual => (actual === nome ? null : nome))}
                  style={[styles.separador, separador === nome && styles.separadorActivo]}
                  accessibilityRole="button"
                  accessibilityState={{ selected: separador === nome }}>
                  <Text style={[styles.separadorTexto, separador === nome && { color: cores.textOnPrimary }]} numberOfLines={1}>{nome}</Text>
                </Pressable>
              ))}
            </ScrollView>

            {separador ? (
              <ConteudoSeparador nome={separador} perfil={perfil} actividades={actividades} aAbrir={abrirPublicacao} cores={cores} styles={styles} />
            ) : null}
          </>
        )}
      </ScrollView>
    </View>
  );
}

function ConteudoSeparador({ nome, perfil, actividades, aAbrir, cores, styles }) {
  if (nome === 'Actividades') {
    return (
      <View style={styles.conteudo}>
        {actividades.length === 0 ? (
          <Text style={[tipografia.bodySmall, { color: cores.textSecondary, textAlign: 'center' }]}>Ainda sem actividades publicadas.</Text>
        ) : actividades.map(a => (
          <Pressable key={a.id} onPress={() => aAbrir(a.id)} style={styles.linhaItem} accessibilityRole="button">
            <View style={{ flex: 1 }}>
              <Text style={tipografia.subtitle}>{a.desafioTitulo ?? 'Actividade'}</Text>
              <Text style={[tipografia.caption, { color: cores.textSecondary }]}>
                {new Date(a.data).toLocaleDateString('pt-PT', { day: '2-digit', month: 'long' })}
              </Text>
            </View>
            <Text style={tipografia.subtitle}>{(a.distanciaKm ?? 0).toLocaleString('pt-PT', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} km</Text>
          </Pressable>
        ))}
      </View>
    );
  }
  if (nome === 'Estatísticas') {
    const e = perfil.estatisticas;
    return (
      <View style={[styles.conteudo, styles.estatisticasGrelha]}>
        {[
          { v: `${e.kmTotais.toLocaleString('pt-PT', { maximumFractionDigits: 1 })}`, r: 'Km totais' },
          { v: horasActivas(e.tempoActivoSeg), r: 'Tempo activo' },
          { v: formatarRitmoMedio(e.ritmoMedioSegKm), r: 'Ritmo médio (corrida)' },
          { v: `${e.diasConsistentesSeguidos}`, r: 'Dias seguidos' },
        ].map(i => (
          <View key={i.r} style={styles.estatistica}>
            <Text style={tipografia.h2}>{i.v}</Text>
            <Text style={[tipografia.caption, { color: cores.textSecondary }]}>{i.r}</Text>
          </View>
        ))}
      </View>
    );
  }
  if (nome === 'Melhores marcas') {
    const marcas = linhasDeMarcas(perfil.marcas);
    return (
      <View style={styles.conteudo}>
        {marcas.length === 0 ? (
          <Text style={[tipografia.bodySmall, { color: cores.textSecondary, textAlign: 'center' }]}>
            Ainda sem marcas. Aparecem depois de uma corrida validada com pelo menos 1 km.
          </Text>
        ) : marcas.map(m => (
          <Pressable key={m.chave} disabled={!m.actividadeId} style={styles.linhaItem} accessibilityRole="text">
            <Text style={[tipografia.subtitle, { flex: 1 }]}>{m.distancia}</Text>
            <Text style={tipografia.h3}>{formatarMarca(m.segundos)}</Text>
          </Pressable>
        ))}
      </View>
    );
  }
  return (
    <View style={styles.conteudo}>
      <Text style={[tipografia.bodySmall, { color: cores.textSecondary, textAlign: 'center' }]}>
        Os segmentos (trechos cronometrados) ainda não estão disponíveis nesta versão.
      </Text>
    </View>
  );
}
