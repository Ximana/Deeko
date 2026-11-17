import React, { useMemo, useState } from 'react';
import { View, ScrollView, Image, Pressable, Alert, StyleSheet, useWindowDimensions } from 'react-native';
import { criarEstilos, COLUNAS_FOTOS, SEPARADOR_FOTOS, TAMANHO_AVATAR } from './estilosPerfilUtilizador';
import { Texto as Text, Avatar, Icone, CabecalhoMarca, VistaFade } from '../../components';
import { espacamento, tipografia, raio } from '../../theme';
import { useTema } from '../../context/ContextoTema';
import { useAutenticacao } from '../../context/ContextoAutenticacao';
import { usePublicacoes } from '../../context/ContextoPublicacoes';
import { ROTAS } from '../../navigation/rotas';
import { actividades as actividadesDemo, amigos } from '../../utils/dadosSimulados';
import { obterPessoa } from '../../utils/pesquisaDemo';
import { calcularNivelUtilizador } from '../../utils/niveis';
import { montarPerfilPublico, nivelDemo } from '../../utils/perfilPublico';
import usePerfilPublico from '../../utils/usePerfilPublico';

const SEPARADORES = ['Actividades', 'Estatísticas', 'Segmentos', 'Melhores marcas'];

const num = n => String(n);

/**
 * Perfil público de uma pessoa - o mesmo ecrã para o próprio utilizador (quando
 * abre o seu perfil a partir de um post) e para qualquer outra pessoa (feed,
 * pesquisa, amigos). Cabeçalho de marca com a roda dentada, identificação (foto,
 * nome, nível, local, números), grelha de fotos de ponta a ponta e 4 separadores.
 */
export default function PerfilUtilizadorDemo({ navigation, route }) {
  const { cores } = useTema();
  const styles = useMemo(() => criarEstilos(cores), [cores]);
  const { width: larguraEcra } = useWindowDimensions();
  const { utilizador: eu } = useAutenticacao();
  const { publicacoes } = usePublicacoes();
  const { id } = route.params ?? {};

  const eProprio = !id || id === eu?.id;
  // Pessoas de exemplo (feed simulado) vêm de obterPessoa; um uid real vem de perfisPublicos
  // (nome e foto em tempo real - o que a pessoa alterou em "Editar perfil").
  const simulada = eProprio ? null : obterPessoa(id);
  const { perfil: perfilReal } = usePerfilPublico(!eProprio && !simulada ? id : null);
  const pessoa = eProprio
    ? { id: eu?.id ?? 'eu', nome: eu?.nome ?? 'Atleta', avatarUrl: eu?.avatarUrl ?? null }
    : simulada ?? perfilReal ?? amigos[0];

  const demo = useMemo(() => montarPerfilPublico(pessoa.id), [pessoa.id]);
  const nivelNome = eProprio ? calcularNivelUtilizador(eu).nome : pessoa.nivel ?? nivelDemo(pessoa.id);

  // Números: os do próprio vêm da conta; os dos outros são de demonstração.
  const [segue, setSegue] = useState(pessoa.relacao === 'AMIGO');
  const seguidores = eProprio ? amigos.length : demo.seguidores + (segue && pessoa.relacao !== 'AMIGO' ? 1 : 0);
  const aSeguir = eProprio ? amigos.length : demo.aSeguir;
  const nActividades = eProprio ? eu?.totalActividades ?? 0 : demo.actividades;
  const local = eProprio ? eu?.cidade ?? 'Angola' : demo.local;

  // Fotos: as do próprio vêm das suas publicações com média; as dos outros são de demonstração.
  const fotos = useMemo(
    () =>
      eProprio
        ? publicacoes
            .filter(p => p.propria)
            .flatMap(p => p.midia ?? [])
            .map(m => ({ id: m.id, uri: m.uri, video: m.tipo === 'video' }))
        : demo.fotos,
    [eProprio, publicacoes, demo.fotos],
  );

  const [separador, setSeparador] = useState(null); // nenhum aberto por omissão, como no design

  const larguraFoto = Math.floor((larguraEcra - SEPARADOR_FOTOS * (COLUNAS_FOTOS - 1)) / COLUNAS_FOTOS);
  const alturaFoto = Math.round(larguraFoto * 1.5);

  const aviso = () => Alert.alert('Em breve', 'As mensagens directas ainda não estão disponíveis nesta versão.');

  const alternarSeguir = () => {
    if (!segue) {
      setSegue(true);
      return;
    }
    Alert.alert('Deixar de seguir', `Deixas de seguir o progresso de ${pessoa.nome}. Tens a certeza?`, [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Deixar de seguir', style: 'destructive', onPress: () => setSegue(false) },
    ]);
  };

  const abrirRoda = () => {
    if (eProprio) {
      navigation.navigate(ROTAS.TAB_PERFIL, { screen: ROTAS.DEFINICOES });
      return;
    }
    Alert.alert(pessoa.nome, undefined, [
      {
        text: 'Denunciar',
        onPress: () => Alert.alert('Obrigado', 'Recebemos a tua denúncia e vamos analisá-la.'),
      },
      { text: 'Bloquear', style: 'destructive', onPress: () => Alert.alert('Bloqueado', `${pessoa.nome} foi bloqueado.`) },
      { text: 'Cancelar', style: 'cancel' },
    ]);
  };

  const editar = () => navigation.navigate(ROTAS.TAB_PERFIL, { screen: ROTAS.EDITAR_PERFIL });

  return (
    <View style={{ flex: 1, backgroundColor: cores.background }}>
      <CabecalhoMarca
        navigation={navigation}
        accaoDireita={
          <Pressable onPress={abrirRoda} hitSlop={10} accessibilityRole="button" accessibilityLabel={eProprio ? 'Definições' : 'Mais opções'}>
            <Icone name="settings" size={24} color={cores.textPrimary} />
          </Pressable>
        }
      />
      <View style={styles.linhaSeparadora} />

      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: espacamento.xxxl }}>
        <VistaFade style={styles.identificacao}>
          <View style={styles.cabecalhoPerfil}>
            <Avatar nome={pessoa.nome} uri={pessoa.avatarUrl} size={TAMANHO_AVATAR} iconeSemFoto />
            <View style={styles.dados}>
              <View style={styles.nomeLinha}>
              <Text style={styles.nome} numberOfLines={2}>{pessoa.nome}</Text>
              <View style={styles.selo}>
                <Text style={styles.seloTexto} numberOfLines={1}>{nivelNome}</Text>
              </View>
            </View>
            <Text style={styles.local}>{local}</Text>
            </View>
          </View>
          <View style={styles.numeros}>
              {[
                { valor: seguidores, rotulo: 'Seguidores' },
                { valor: aSeguir, rotulo: 'A seguir' },
                { valor: nActividades, rotulo: 'Actividades' },
              ].map(n => (
                <View key={n.rotulo} style={styles.numero}>
                  <Text style={styles.numeroValor}>{num(n.valor)}</Text>
                  <Text style={styles.numeroRotulo}>{n.rotulo}</Text>
                </View>
              ))}
            </View>
          <View style={styles.accoes}>
              {eProprio ? (
                <Pressable onPress={editar} style={styles.pilulaPequena} accessibilityRole="button" accessibilityLabel="Editar perfil">
                  <Text style={styles.pilulaPequenaTexto}>Editar</Text>
                </Pressable>
              ) : (
                <>
                  <Pressable
                    onPress={alternarSeguir}
                    style={[styles.pilulaPequena, segue && styles.pilulaPequenaCheia]}
                    accessibilityRole="button"
                    accessibilityLabel={segue ? 'A seguir' : 'Seguir'}>
                    <Text style={[styles.pilulaPequenaTexto, segue && { color: cores.textOnPrimary }]}>{segue ? 'A seguir' : 'Seguir'}</Text>
                  </Pressable>
                  <Pressable onPress={aviso} style={styles.pilulaPequena} accessibilityRole="button" accessibilityLabel="Enviar mensagem">
                    <Text style={styles.pilulaPequenaTexto}>Mensagem</Text>
                  </Pressable>
                </>
              )}
            </View>
        </VistaFade>

        {/* Grelha de fotos de ponta a ponta, 5 colunas. */}
        {fotos.length ? (
          <View style={styles.grelha}>
            {fotos.map(foto => (
              <View key={foto.id} style={{ width: larguraFoto, height: alturaFoto }}>
                <Image source={typeof foto.uri === 'number' ? foto.uri : { uri: foto.uri }} style={styles.foto} resizeMode="cover" />
                {foto.video ? (
                  <View style={styles.videoMarca}>
                    <Icone name="play" size={14} color={cores.white} />
                  </View>
                ) : null}
              </View>
            ))}
          </View>
        ) : (
          <Text style={styles.semFotos}>Ainda sem fotos.</Text>
        )}
        <View style={styles.linhaSeparadora} />

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.separadores}>
          {SEPARADORES.map(nome => (
            <Pressable
              key={nome}
              onPress={() => setSeparador(actual => (actual === nome ? null : nome))}
              style={[styles.separador, separador === nome && styles.separadorActivo]}
              accessibilityRole="button"
              accessibilityState={{ selected: separador === nome }}>
              <Text style={[styles.separadorTexto, separador === nome && { color: cores.textOnPrimary }]} numberOfLines={1}>
                {nome}
              </Text>
            </Pressable>
          ))}
        </ScrollView>

        {separador ? <ConteudoSeparador nome={separador} demo={demo} cores={cores} styles={styles} /> : null}
      </ScrollView>
    </View>
  );
}

function ConteudoSeparador({ nome, demo, cores, styles }) {
  if (nome === 'Actividades') {
    return (
      <View style={styles.conteudo}>
        {actividadesDemo.map(a => (
          <View key={a.id} style={styles.linhaItem}>
            <View style={{ flex: 1 }}>
              <Text style={tipografia.subtitle}>{a.titulo}</Text>
              <Text style={[tipografia.caption, { color: cores.textSecondary }]}>
                {new Date(a.data).toLocaleDateString('pt-PT', { day: '2-digit', month: 'long' })}
              </Text>
            </View>
            <Text style={tipografia.subtitle}>{String(a.distanciaKm).replace('.', ',')} km</Text>
          </View>
        ))}
      </View>
    );
  }
  if (nome === 'Estatísticas') {
    const e = demo.estatisticas;
    return (
      <View style={[styles.conteudo, styles.estatisticasGrelha]}>
        {[
          { v: `${e.kmTotais}`, r: 'Km totais' },
          { v: `${e.horasActivas} h`, r: 'Tempo activo' },
          { v: e.ritmoMedio, r: 'Ritmo médio' },
          { v: `${e.pontos}`, r: 'Pontos' },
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
    return (
      <View style={styles.conteudo}>
        {demo.marcas.map(m => (
          <View key={m.distancia} style={styles.linhaItem}>
            <Text style={[tipografia.subtitle, { flex: 1 }]}>{m.distancia}</Text>
            <Text style={tipografia.h3}>{m.tempo}</Text>
          </View>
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
