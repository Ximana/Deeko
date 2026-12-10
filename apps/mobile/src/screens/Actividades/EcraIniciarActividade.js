import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  View,
  ScrollView,
  StyleSheet,
  Pressable,
  Animated,
  Easing,
  PanResponder,
  Alert,
  Share,
  Platform,
  useWindowDimensions,
} from 'react-native';
import Geolocation from '@react-native-community/geolocation';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useFocusEffect } from '@react-navigation/native';
import { Texto as Text, Icone, MapaPercurso, CabecalhoMarca, SelectActividade, ResumoActividade, FolhaDetalhesActividade } from '../../components';
import { formatarTempo, formatarDistancia, formatarPaceCurto, formatarDataHora } from '../../utils/formatosActividade';
import { raio, espacamento, tipografia } from '../../theme';
import { estiloFolha } from '../../theme/folha';
import { useTema } from '../../context/ContextoTema';
import { useActividadeEmCurso } from '../../context/ContextoActividadeEmCurso';
import { useAutenticacao } from '../../context/ContextoAutenticacao';
import { distanciaTotal } from '../../utils/geolocalizacao';
import { pedirPermissaoLocalizacao, qualidadeSinal } from '../../utils/permissaoLocalizacao';
import { useActividades } from '../../context/ContextoActividades';
import { lerLocais } from '../../services/actividades/consultas';
import { construirActividade } from '../../utils/actividadeModelo';
import pacote from '../../../package.json';
import { prepararTilesOffline } from '../../utils/mapaOffline';
import { verificarFraude } from '../../utils/deteccaoFraude';
import { calcularPontosActividade } from '../../utils/regrasPontuacao';
import { diasSeguidosSeConcluirAgora } from '../../utils/consistencia';
import { carregarRegrasPontuacao, regrasPontuacaoActuais } from '../../services/firebase';
import {
  velocidadeMediaKmH as calcularVelocidadeMediaKmH,
  velocidadeMaximaKmH as calcularVelocidadeMaximaKmH,
  elevacaoGanho as calcularElevacaoGanho,
  estimarCalorias,
} from '../../utils/metricasActividade';
import { calcularSplits } from '../../utils/splitsActividade';
import { ESTILO_CLARO, ESTILO_ESCURO } from '../../components/MapaPercurso';
import { usePublicacoes } from '../../context/ContextoPublicacoes';
import { preferenciasDe } from '../../services/firebase/perfil';
import { registarEvento, EVENTOS } from '../../services/firebase/telemetria';

/**
 * "Pra cima deles" - UM ÚNICO ECRÃ para todas as fases da actividade.
 * Muda só o estado do ecrã e os dizeres:
 *
 *   PRONTO     [Kibidi ▾]   ⋮   [Kukulo-kukulo]   → começa a actividade
 *   EM_CURSO   [Banzelar]   ⋮   [lixo]            → pausa / descarta; arrastar o botão ➜ no mapa termina
 *                                                     e o painel ⋮ abre com "Terminar")
 *   CONCLUIDA  folha com o resumo + [Concluir]    → volta ao PRONTO (última fase: o resumo
 *                                                     já traz tudo, não há ecrã de detalhe a seguir)
 *
 * A fase não é guardada à parte, deriva do estado global:
 *   resultado != null → CONCLUIDA; actividade a decorrer → EM_CURSO; senão PRONTO.
 * (A actividade em curso vive em ContextoActividadeEmCurso, por isso continua
 * a contar mesmo que se mude de separador.)
 */
const FASE = { PRONTO: 'PRONTO', EM_CURSO: 'EM_CURSO', CONCLUIDA: 'CONCLUIDA' };

// Dizeres de cada fase - é só aqui que se mudam.
const TEXTOS = {
  comecar: 'Kukulo-kukulo',
  pausar: 'Banzelar',
  retomar: 'Kukulo-kukulo',
  terminar: 'Terminar',
  concluido: 'Actividade concluída',
  fechar: 'Concluir',
};

const TIPOS = [
  { chave: 'CORRIDA', label: 'Kibidi', icon: 'trending-up' },
  { chave: 'CICLISMO', label: 'Pedalada', icon: 'wind' },
  { chave: 'CAMINHADA', label: 'Matutinar', icon: 'map-pin' },
];

const LARGURA_CARTAO = 104;
const PISTA_BOTAO = 46;
const PISTA_MARGEM = 4;
// Barra inferior (recolhida) e folha de opções (expandida). A folha sobe por
// cima do mapa - puxando o puxador, deslizando a barra ou tocando nele.
const ALTURA_BARRA = 72;
const ALTURA_FOLHA_MAX = 470;

// Parâmetros do GPS por tipo (ver comentários originais: distanceFilter
// manda no iOS; interval/fastestInterval só no Android).
const CONFIG_GPS_POR_TIPO = {
  CAMINHADA: { distanceFilter: 8, interval: 5000, fastestInterval: 3000 },
  CORRIDA: { distanceFilter: 5, interval: 4000, fastestInterval: 2000 },
  CICLISMO: { distanceFilter: 12, interval: 3000, fastestInterval: 1500 },
};

// Se o GPS deixar de responder em silêncio (túnel, prédio), assume "sem sinal".
const TEMPO_SEM_ACTUALIZACAO_SEM_SINAL_MS = 20 * 1000;
const INTERVALO_VERIFICACAO_SINAL_MS = 5 * 1000;

const LABEL_SINAL = {
  a_procurar: 'A obter sinal de GPS…',
  fraco: 'Sinal de GPS fraco',
  muito_fraco: 'Sinal de GPS muito fraco',
  sem_sinal: 'Sem sinal de GPS, o percurso pode não estar a ser gravado',
};

// Dica única sobre a permissão "Sempre" no iOS (ver docs/CONFIGURAR_ACTIVIDADE_SEGUNDO_PLANO.md).
const CHAVE_DICA_LOCALIZACAO_SEMPRE_IOS = '@deeko/dicaLocalizacaoSempreIOSVista';

function corPontoSinal(cores, estadoSinal) {
  switch (estadoSinal) {
    case 'bom':
      return cores.success;
    case 'fraco':
      return cores.warning;
    case 'muito_fraco':
    case 'sem_sinal':
      return cores.error;
    default:
      return cores.textMuted;
  }
}

export default function EcraIniciarActividade({ navigation, route }) {
  const { cores, escuro } = useTema();
  const styles = useMemo(() => criarEstilos(cores), [cores]);
  const { height: alturaEcra } = useWindowDimensions();
  const {
    actividade,
    emCurso,
    pausada,
    segundosDecorridos,
    iniciar,
    pausar,
    retomar,
    adicionarPonto,
    terminar,
    descartar: descartarActividade,
    confirmarRecuperacao,
    definirNoEcraAcompanhamento,
    preferencias,
    alternarPreferencia,
  } = useActividadeEmCurso();
  const { utilizador } = useAutenticacao();
  const { uid: uidSync, concluir: guardarConcluida } = useActividades();
  const { publicarActividade } = usePublicacoes();

  const [tipo, setTipo] = useState(route?.params?.tipo ?? 'CORRIDA');
  const [resultado, setResultado] = useState(null);
  // Fase 7: "Concluir" também publica no feed (se o servidor validar a actividade) - a pessoa escolhe quem vê.
  const [publicarNoFeed, setPublicarNoFeed] = useState(true);
  const [visibilidadeFeed, setVisibilidadeFeed] = useState('AMIGOS');
  const [legendaFeed, setLegendaFeed] = useState('');
  // Detalhes facultativos pedidos ao arrastar para terminar (foto/vídeo, dispositivos, dificuldade).
  const [detalhesAbertos, setDetalhesAbertos] = useState(false);
  const [midiaFeed, setMidiaFeed] = useState([]);
  const [detalhesFeed, setDetalhesFeed] = useState(null);
  const pausadaPelaFolhaRef = useRef(false);
  const [aConcluir, setAConcluir] = useState(false);
  const [painelAberto, setPainelAberto] = useState(false);
  const [cartaoOculto, setCartaoOculto] = useState(false);
  const [semPermissao, setSemPermissao] = useState(false);
  const [estadoSinal, setEstadoSinal] = useState('a_procurar');
  const [mostrarDicaSempreIOS, setMostrarDicaSempreIOS] = useState(false);

  // 0 = folha recolhida (só a barra), 1 = folha aberta com as opções.
  const progresso = useRef(new Animated.Value(0)).current;
  const abertoRef = useRef(false);
  const scrollYRef = useRef(0);
  const cartaoX = useRef(new Animated.Value(0)).current;
  // "Desliza para terminar": posição do botão e largura útil da pista.
  const deslizeX = useRef(new Animated.Value(0)).current;
  const cursoDeslizeRef = useRef(0);
  const [cursoDeslize, setCursoDeslize] = useState(0);
  const terminarRef = useRef(() => {});
  const watchIdRef = useRef(null);
  const ultimaPosicaoMs = useRef(null);
  const tilesOfflinePedidosRef = useRef(false);

  const fase = resultado ? FASE.CONCLUIDA : emCurso ? FASE.EM_CURSO : FASE.PRONTO;
  const tipoActividade = actividade?.tipo ?? tipo;

  // Esconde o indicador flutuante de "actividade em curso" enquanto se está
  // neste ecrã (a própria actividade já está à vista).
  useFocusEffect(
    React.useCallback(() => {
      definirNoEcraAcompanhamento(true);
      return () => definirNoEcraAcompanhamento(false);
    }, [definirNoEcraAcompanhamento]),
  );

  // Ao mudar de fase, o painel por cima da barra fecha sempre.
  useEffect(() => {
    progresso.setValue(0);
    abertoRef.current = false;
    setPainelAberto(false);
  }, [fase, progresso]);

  // PRONTO: leitura única do GPS só para mostrar o estado do sinal antes de
  // começar. O mapa já segue a posição sozinho (`seguirUtilizador`).
  useEffect(() => {
    if (fase !== FASE.PRONTO) return undefined;
    let activo = true;
    setEstadoSinal('a_procurar');
    (async () => {
      const permitido = await pedirPermissaoLocalizacao();
      if (!activo) return;
      setSemPermissao(!permitido);
      if (!permitido) return;
      Geolocation.getCurrentPosition(
        posicao => activo && setEstadoSinal(qualidadeSinal(posicao.coords.accuracy)),
        () => activo && setEstadoSinal('sem_sinal'),
        { enableHighAccuracy: true, timeout: 15000 },
      );
    })();
    return () => {
      activo = false;
    };
  }, [fase]);

  // EM_CURSO: localização em directo - regista um ponto sempre que a posição
  // muda. Só corre enquanto há actividade; a actividade em si vive no contexto.
  useEffect(() => {
    if (!emCurso) return undefined;
    let activo = true;
    tilesOfflinePedidosRef.current = false;
    ultimaPosicaoMs.current = null;
    setEstadoSinal('a_procurar');

    (async () => {
      const permitido = await pedirPermissaoLocalizacao();
      if (!activo) return;
      setSemPermissao(!permitido);
      if (!permitido) return;

      if (Platform.OS === 'ios') {
        try {
          const jaVista = await AsyncStorage.getItem(CHAVE_DICA_LOCALIZACAO_SEMPRE_IOS);
          if (!jaVista && activo) setMostrarDicaSempreIOS(true);
        } catch (erro) {
          if (activo) setMostrarDicaSempreIOS(true);
        }
      }

      watchIdRef.current = Geolocation.watchPosition(
        posicao => {
          ultimaPosicaoMs.current = Date.now();
          const { latitude, longitude, accuracy, altitude } = posicao.coords;
          setEstadoSinal(qualidadeSinal(accuracy));

          // Pré-descarrega tiles à volta do ponto de partida (em segundo plano).
          if (!tilesOfflinePedidosRef.current) {
            tilesOfflinePedidosRef.current = true;
            prepararTilesOffline({
              latitude,
              longitude,
              tipo: tipoActividade,
              estilo: escuro ? ESTILO_ESCURO : ESTILO_CLARO,
            });
          }

          adicionarPonto({
            latitude,
            longitude,
            precisao: accuracy,
            timestamp: posicao.timestamp,
            altitude: typeof altitude === 'number' ? altitude : undefined,
            ficticia: Platform.OS === 'android' ? !!posicao.mocked : false,
          });
        },
        erro => {
          console.warn('Geolocalização indisponível:', erro?.message);
          setEstadoSinal('sem_sinal');
        },
        { enableHighAccuracy: true, ...(CONFIG_GPS_POR_TIPO[tipoActividade] ?? CONFIG_GPS_POR_TIPO.CORRIDA) },
      );
    })();

    return () => {
      activo = false;
      if (watchIdRef.current != null) {
        Geolocation.clearWatch(watchIdRef.current);
        watchIdRef.current = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [emCurso, tipoActividade]);

  // Complementa o erro do GPS: se não chegar posição nova há muito tempo,
  // assume "sem sinal" mesmo sem erro explícito.
  useEffect(() => {
    if (!emCurso || semPermissao) return undefined;
    const id = setInterval(() => {
      if (!ultimaPosicaoMs.current) return;
      if (Date.now() - ultimaPosicaoMs.current > TEMPO_SEM_ACTUALIZACAO_SEM_SINAL_MS) {
        setEstadoSinal('sem_sinal');
      }
    }, INTERVALO_VERIFICACAO_SINAL_MS);
    return () => clearInterval(id);
  }, [emCurso, semPermissao]);

  // ---- Valores mostrados no cartão, conforme a fase -----------------------
  const pontos = useMemo(() => actividade?.pontos ?? [], [actividade?.pontos]);
  const segundos = emCurso ? segundosDecorridos() : 0;
  // Só recalcula quando chega um ponto novo (não a cada segundo do cronómetro): em
  // actividades de horas, somar milhares de pontos por segundo era trabalho desperdiçado.
  const distanciaKm = useMemo(() => (emCurso ? distanciaTotal(pontos) : 0), [emCurso, pontos]);

  // ---- Acções --------------------------------------------------------------
  const alturaFolha = Math.min(ALTURA_FOLHA_MAX, alturaEcra * 0.6);
  const alturaFolhaRef = useRef(alturaFolha);
  alturaFolhaRef.current = alturaFolha;

  const animarPainel = abrir => {
    abertoRef.current = abrir;
    setPainelAberto(abrir);
    Animated.timing(progresso, {
      toValue: abrir ? 1 : 0,
      duration: 220,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: false, // anima "height"
    }).start();
  };
  const alternarPainel = () => animarPainel(!abertoRef.current);

  // Gesto: deslizar para cima na barra abre a folha; com ela aberta (e a lista
  // no topo) deslizar para baixo fecha. A folha acompanha o dedo e, ao soltar,
  // abre/fecha conforme a velocidade ou a metade por onde passou.
  const gesto = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponder: (_, g) => {
        const vertical = Math.abs(g.dy) > 8 && Math.abs(g.dy) > Math.abs(g.dx) * 1.5;
        if (!vertical) return false;
        return abertoRef.current ? g.dy > 0 && scrollYRef.current <= 0 : g.dy < 0;
      },
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: () => {
        progresso.stopAnimation();
      },
      onPanResponderMove: (_, g) => {
        const curso = alturaFolhaRef.current - ALTURA_BARRA;
        const inicio = abertoRef.current ? 1 : 0;
        progresso.setValue(Math.min(1, Math.max(0, inicio - g.dy / curso)));
      },
      onPanResponderRelease: (_, g) => {
        const curso = alturaFolhaRef.current - ALTURA_BARRA;
        const inicio = abertoRef.current ? 1 : 0;
        const p = Math.min(1, Math.max(0, inicio - g.dy / curso));
        animarPainel(g.vy < -0.5 ? true : g.vy > 0.5 ? false : p > 0.5);
      },
      onPanResponderTerminate: () => animarPainel(abertoRef.current),
    }),
  ).current;

  const alternarCartao = () => {
    const ocultar = !cartaoOculto;
    Animated.timing(cartaoX, {
      toValue: ocultar ? -(LARGURA_CARTAO + espacamento.lg + 12) : 0,
      duration: 220,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
    setCartaoOculto(ocultar);
  };

  // Arrastar o botão para a direita até ao fim da pista pede para terminar.
  // Se não chegar ao fim, volta ao início. Ao chegar, termina sem confirmação.
  const gestoTerminar = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: () => deslizeX.stopAnimation(),
      onPanResponderMove: (_, g) => {
        deslizeX.setValue(Math.min(cursoDeslizeRef.current, Math.max(0, g.dx)));
      },
      onPanResponderRelease: (_, g) => {
        const curso = cursoDeslizeRef.current;
        const chegou = curso > 0 && g.dx >= curso * 0.85;
        Animated.timing(deslizeX, { toValue: 0, duration: 180, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
        if (chegou) terminarRef.current();
      },
      onPanResponderTerminate: () => {
        Animated.timing(deslizeX, { toValue: 0, duration: 180, useNativeDriver: true }).start();
      },
    }),
  ).current;

  const comecar = () => {
    setResultado(null);
    setMostrarDicaSempreIOS(false);
    iniciar(tipo);
  };

  const alternarPausa = () => (pausada ? retomar() : pausar());

  const partilharMensagem = async (latitude, longitude, prefixo) => {
    const link = `https://www.google.com/maps?q=${latitude},${longitude}`;
    try {
      await Share.share({ message: `${prefixo} ${link}` });
    } catch (erro) {
      // Partilha cancelada - nada a fazer.
    }
  };

  // Antes de começar lê a posição actual; durante a actividade usa o último ponto.
  const partilharLocalizacao = () => {
    const ultimo = pontos[pontos.length - 1];
    if (emCurso && ultimo) {
      partilharMensagem(ultimo.latitude, ultimo.longitude, 'Estou a treinar agora com a Deeko, a minha localização em directo:');
      return;
    }
    Geolocation.getCurrentPosition(
      posicao =>
        partilharMensagem(
          posicao.coords.latitude,
          posicao.coords.longitude,
          'Vou treinar com a Deeko, esta é a minha localização agora:',
        ),
      () => Alert.alert('Sem localização', 'Ainda não há uma posição de GPS para partilhar.'),
      { enableHighAccuracy: true, timeout: 15000 },
    );
  };

  // Gravação recuperada depois de a app ter sido fechada pelo sistema (ver
  // ContextoActividadeEmCurso): fica em pausa e o utilizador decide.
  const avisoRecuperacaoRef = useRef(false);
  useEffect(() => {
    if (!actividade?.recuperada) {
      avisoRecuperacaoRef.current = false;
      return;
    }
    if (avisoRecuperacaoRef.current) return;
    avisoRecuperacaoRef.current = true;
    const escolher = opcao => {
      registarEvento(EVENTOS.ACTIVIDADE_RECUPERADA, { opcao });
    };
    Alert.alert(
      'Actividade recuperada',
      `A app foi fechada durante a actividade (${formatarDataHora(new Date(actividade.inicioMs).toISOString())}). O percurso gravado até aí foi recuperado e o tempo em que não houve gravação não conta.`,
      [
        {
          text: 'Continuar',
          onPress: () => {
            escolher('continuar');
            confirmarRecuperacao();
            retomar();
          },
        },
        {
          text: 'Terminar e guardar',
          onPress: () => {
            escolher('terminar');
            confirmarRecuperacao();
            terminarRef.current?.();
          },
        },
        {
          text: 'Descartar',
          style: 'destructive',
          onPress: () => {
            escolher('descartar');
            descartarActividade();
          },
        },
      ],
      { cancelable: false },
    );
  }, [actividade?.recuperada]); // eslint-disable-line react-hooks/exhaustive-deps

  const descartar = () => {
    Alert.alert('Descartar actividade?', 'O progresso não será guardado.', [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Descartar', style: 'destructive', onPress: () => descartarActividade() },
    ]);
  };

  // Deslizar até ao fim termina logo a actividade, sem pedir confirmação.
  // Arrastar o botão (ou "Terminar e guardar") abre primeiro a folha de detalhes facultativos; a actividade fica em pausa.
  terminarRef.current = () => {
    if (!actividade || aConcluir || detalhesAbertos) return;
    if (!pausada) { pausar(); pausadaPelaFolhaRef.current = true; }
    setDetalhesAbertos(true);
  };
  const cancelarDetalhes = () => {
    setDetalhesAbertos(false);
    if (pausadaPelaFolhaRef.current) { pausadaPelaFolhaRef.current = false; retomar(); }
  };
  const confirmarDetalhes = ({ titulo, descricao, midia, dificuldade, dispositivos }) => {
    pausadaPelaFolhaRef.current = false;
    setLegendaFeed(descricao ?? '');
    setPublicarNoFeed(preferenciasDe(utilizador).partilharActividades !== false); // Definições > Publicar actividades por omissão
    setMidiaFeed(midia ?? []);
    setDetalhesFeed(dificuldade || dispositivos?.length ? { dificuldade: dificuldade ?? null, dispositivos: dispositivos ?? [] } : null);
    setDetalhesAbertos(false);
    concluir({ titulo, descricao, dificuldade, dispositivos });
  };

  const concluir = async (detalhesActividade = null) => {
    if (!actividade || aConcluir) return;
    setAConcluir(true);
    try {
      const segundosFinais = segundosDecorridos();
      const duracaoMin = Math.max(1, Math.round(segundosFinais / 60));
      const distanciaArredondada = Number(distanciaKm.toFixed(2));
      const tipoFinal = actividade.tipo;

      // Verificação anti-fraude (ver utils/deteccaoFraude.js).
      // O histórico recente vem do telemóvel (cache do servidor + por enviar): funciona sem rede.
      const locais = await lerLocais(uidSync ?? 'demo').catch(() => ({ pendentes: [], cache: [] }));
      const historicoRecente = [...locais.pendentes, ...locais.cache].sort((a, b) => (b.inicioMs ?? 0) - (a.inicioMs ?? 0));
      const { valida, motivos: motivosFraude } = verificarFraude({
        pontos,
        tipo: tipoFinal,
        distanciaKm: distanciaArredondada,
        duracaoMin,
        totalPontosRecebidos: actividade.totalPontosRecebidos ?? pontos.length,
        totalPontosFicticios: actividade.totalPontosFicticios ?? 0,
        historicoRecente: historicoRecente.slice(0, 10),
      });

      const velocidadeMediaKmH = calcularVelocidadeMediaKmH(distanciaArredondada, duracaoMin);
      const velocidadeMaximaKmH = calcularVelocidadeMaximaKmH(pontos);
      const elevacaoGanhoM = calcularElevacaoGanho(pontos);
      const calorias = estimarCalorias({ tipo: tipoFinal, duracaoMin, pesoKg: utilizador?.pesoKg });
      const splits = calcularSplits(pontos);

      // SÓ UMA ESTIMATIVA (Fase 4): o servidor valida o percurso e decide os pontos; o valor
      // oficial chega depois (actividade.pontosGanhos e saldo do perfil). Por isso não se envia
      // `patrocinada` nem nada que dê pontos - e esta chamada não toca no saldo.
      // Regras: as da configuração do servidor (em cache), sem esperar pela rede.
      carregarRegrasPontuacao();
      const { total: pontosGanhos } = calcularPontosActividade({
        tipo: tipoFinal,
        distanciaKm: distanciaArredondada,
        duracaoMin,
        valida,
        diasConsistentesSeguidos: diasSeguidosSeConcluirAgora(utilizador),
        regras: regrasPontuacaoActuais(),
      });

      // O id foi gerado quando a actividade começou: reenviar nunca a duplica no servidor.
      const fimMs = Date.now();
      const { actividade: concluida, segmentos } = construirActividade({
        id: actividade.id,
        utilizadorId: uidSync ?? 'demo',
        tipo: tipoFinal,
        inicioMs: actividade.inicioMs,
        fimMs,
        duracaoSeg: segundosFinais,
        distanciaKm: distanciaArredondada,
        velocidadeMediaKmH,
        velocidadeMaximaKmH,
        elevacaoGanhoM,
        calorias,
        splits,
        pontos,
        contadoresGps: { recebidos: actividade.totalPontosRecebidos, ficticios: actividade.totalPontosFicticios },
        verificacaoLocal: { valida, motivos: motivosFraude },
        pontosEstimados: pontosGanhos,
        versaoApp: pacote.version,
        plataforma: Platform.OS,
        // Detalhes facultativos da folha "Terminar actividade": ficam guardados na actividade, mesmo sem publicar.
        // O título escrito substitui o automático (em branco -> automático, ver construirActividade).
        titulo: detalhesActividade?.titulo,
        descricao: detalhesActividade?.descricao,
        dificuldade: detalhesActividade?.dificuldade,
        dispositivos: detalhesActividade?.dispositivos,
      });

      // 1.º no telemóvel (lança se não conseguir: então a gravação em curso NÃO é apagada),
      // 2.º sincroniza em segundo plano - sem rede fica na fila e segue quando voltar.
      const guardada = await guardarConcluida({ actividade: concluida, segmentos });

      registarEvento(EVENTOS.ACTIVIDADE_CONCLUIDA, {
        tipo: tipoFinal,
        distancia_km: distanciaArredondada,
        duracao_min: duracaoMin,
        valida,
      });

      // Primeiro guarda o resultado, depois termina: assim o ecrã passa
      // directamente de EM_CURSO para CONCLUIDA, sem um "flash" de PRONTO.
      setResultado({
        id: guardada.id,
        titulo: guardada.titulo,
        data: new Date(guardada.fimMs).toISOString(),
        estadoSync: uidSync ? 'PENDENTE' : null,
        tipo: tipoFinal,
        segundos: segundosFinais,
        duracaoMin,
        distanciaKm: distanciaArredondada,
        pontosGanhos,
        pontosPercurso: pontos,
        velocidadeMediaKmH,
        velocidadeMaximaKmH,
        elevacaoGanhoM,
        calorias,
        splits,
        valida,
        motivosFraude,
      });
      terminar();
    } catch (erro) {
      // Não conseguiu guardar no telemóvel (ex.: sem espaço): a gravação continua em curso.
      Alert.alert(
        'Não foi possível guardar',
        'Liberta espaço no telemóvel e tenta terminar outra vez. A tua actividade continua a gravar.',
      );
    } finally {
      setAConcluir(false);
    }
  };

  // "Concluir" fecha o resumo e volta ao estado inicial do ecrã.
  // Também publica a actividade no feed local (como uma dica normal) - ver `publicarActividade`.
  // O aviso aos amigos/seguidores já NÃO sai daqui: a actividade chega ao servidor pela fila de
  // sincronização (que não perde nada sem rede) e a Fase 7/8 publica no feed e notifica por Function.
  const fecharResumo = () => {
    if (resultado) {
      publicarActividade(resultado, { publicar: publicarNoFeed, visibilidade: visibilidadeFeed, texto: legendaFeed.trim() || null, midia: midiaFeed, detalhes: detalhesFeed })?.catch?.(() => {});
    }
    setResultado(null);
    setLegendaFeed('');
    setMidiaFeed([]);
    setDetalhesFeed(null);
    if (cartaoOculto) {
      cartaoX.setValue(0);
      setCartaoOculto(false);
    }
  };

  const dispensarDicaSempreIOS = () => {
    setMostrarDicaSempreIOS(false);
    AsyncStorage.setItem(CHAVE_DICA_LOCALIZACAO_SEMPRE_IOS, '1').catch(() => {});
  };

  // ---- Derivados de apresentação ------------------------------------------
  const tipoActual = TIPOS.find(t => t.chave === tipoActividade) ?? TIPOS[0];
  const corGps = corPontoSinal(cores, estadoSinal);
  const labelGps = semPermissao ? 'Sem GPS' : estadoSinal === 'a_procurar' ? 'A localizar…' : 'GPS';

  const aviso =
    fase !== FASE.EM_CURSO
      ? null
      : semPermissao
        ? { texto: 'Sem localização, os pontos vão contar só pelo tempo', cor: cores.warning }
        : estadoSinal !== 'bom'
          ? { texto: LABEL_SINAL[estadoSinal], cor: corPontoSinal(cores, estadoSinal) }
          : null;

  const estadoActividade = pausada ? (actividade?.pausaAutomatica ? 'Sem movimento' : 'Em pausa') : 'Em curso';

  return (
    <View style={{ flex: 1, backgroundColor: cores.background }}>
      <CabecalhoMarca navigation={navigation} />

      <FolhaDetalhesActividade
        visivel={detalhesAbertos}
        aConcluir={aConcluir}
        onConfirmar={confirmarDetalhes}
        onCancelar={cancelarDetalhes}
      />

      {fase === FASE.CONCLUIDA ? (
        <ResumoActividade
          tipo={resultado.tipo}
          data={resultado.data}
          titulo={TEXTOS.concluido}
          subtitulo={`${resultado.titulo} · ${formatarDataHora(resultado.data)}`}
          pontosGanhos={resultado.pontosGanhos}
          pontosEstimados={!!resultado.estadoSync}
          estadoSync={resultado.estadoSync}
          distanciaKm={resultado.distanciaKm}
          segundos={resultado.segundos}
          velocidadeMediaKmH={resultado.velocidadeMediaKmH}
          velocidadeMaximaKmH={resultado.velocidadeMaximaKmH}
          calorias={resultado.calorias}
          elevacaoGanhoM={resultado.elevacaoGanhoM}
          splits={resultado.splits}
          mostrarSplits={preferencias.segmentacao}
          percurso={resultado.pontosPercurso}
          valida={resultado.valida}
          motivosFraude={resultado.motivosFraude}
          acaoTitulo={TEXTOS.fechar}
          onAcao={fecharResumo}
          publicacao={
            resultado.valida === false || !uidSync
              ? null
              : {
                  activo: publicarNoFeed,
                  onMudarActivo: setPublicarNoFeed,
                  visibilidade: visibilidadeFeed,
                  onMudarVisibilidade: setVisibilidadeFeed,
                  bloqueado: preferenciasDe(utilizador).perfilPublico === false,
                  legenda: legendaFeed,
                  onMudarLegenda: setLegendaFeed,
                }
          }
        />
      ) : (
      <View style={styles.corpoEcra}>
      {/* Com a barra recolhida o mapa acaba logo acima dela; a folha aberta
          sobrepõe-se ao mapa (não o redimensiona). */}
      <View style={[styles.mapaArea, { marginBottom: ALTURA_BARRA }]}>
        <MapaPercurso
          coordenadas={pontos}
          seguirUtilizador
          mostrarMarcadores={false}
          style={styles.mapa}
        />

        {/* Estado da actividade + avisos de GPS, no topo do mapa. */}
        {fase === FASE.EM_CURSO ? (
          <View style={styles.topo} pointerEvents="box-none">
            <View style={styles.estadoPilula}>
              <View style={[styles.estadoPonto, pausada && styles.estadoPontoPausada]} />
              <Text style={[tipografia.bodySmall, styles.estadoTexto]}>
                {tipoActual.label} · {estadoActividade}
              </Text>
            </View>
            {aviso ? (
              <View style={[styles.avisoBanner, { borderColor: aviso.cor }]}>
                <Icone name="alert-triangle" size={14} color={aviso.cor} />
                <Text style={[tipografia.caption, styles.avisoTexto]} numberOfLines={2}>{aviso.texto}</Text>
              </View>
            ) : null}
            {!aviso && mostrarDicaSempreIOS ? (
              <Pressable
                onPress={dispensarDicaSempreIOS}
                style={[styles.avisoBanner, { borderColor: cores.border }]}
                accessibilityRole="button"
                accessibilityLabel="Dica sobre a permissão de localização, toca para dispensar">
                <Icone name="info" size={14} color={cores.textSecondary} />
                <Text style={[tipografia.caption, styles.avisoTexto]} numberOfLines={3}>
                  Dica: escolhe "Sempre" na localização para o cronómetro continuar com o ecrã bloqueado.
                </Text>
                <Icone name="x" size={14} color={cores.textMuted} />
              </Pressable>
            ) : null}
          </View>
        ) : null}

        {/* Cartão de estatísticas: compacto e ocultável. O botão do topo
            esconde-o para a esquerda; o botão circular em baixo volta a
            mostrá-lo. No resumo não aparece (os valores estão na folha). */}
        {fase !== FASE.CONCLUIDA ? (
          <>
            <Animated.View style={[styles.cartaoStats, { transform: [{ translateX: cartaoX }] }]}>
              <Pressable
                onPress={alternarCartao}
                hitSlop={10}
                style={styles.ocultarBotao}
                accessibilityRole="button"
                accessibilityLabel="Ocultar estatísticas">
                <Icone name="chevron-left" size={16} color={cores.textOnPrimary} />
              </Pressable>

              <View style={styles.statBloco}>
                <Text style={styles.statValor}>{formatarTempo(segundos)}</Text>
                <Text style={styles.statLabel}>Tempo</Text>
              </View>
              <View style={styles.statBloco}>
                <Text style={styles.statValor}>{formatarDistancia(distanciaKm)}</Text>
                <Text style={styles.statLabel}>Distância (km)</Text>
              </View>
              <View style={styles.statBloco}>
                <Text style={styles.statValor}>{formatarPaceCurto(segundos, distanciaKm)}</Text>
                <Text style={styles.statLabel}>Pace</Text>
              </View>

              <View style={styles.divisor} />
              <Text style={[styles.gpsTexto, { color: corGps }]}>{labelGps}</Text>
            </Animated.View>

            {/* Com o cartão recolhido fica uma pílula compacta no mesmo sítio, a
                mostrar tempo e distância em directo; tocar nela volta a abrir o cartão. */}
            {cartaoOculto ? (
              <Pressable
                onPress={alternarCartao}
                hitSlop={8}
                style={styles.pilulaStats}
                accessibilityRole="button"
                accessibilityLabel="Mostrar estatísticas">
                <Text style={styles.pilulaValor}>{formatarTempo(segundos)}</Text>
                <View style={styles.pilulaSeparador} />
                <Text style={styles.pilulaValor}>{formatarDistancia(distanciaKm)} km</Text>
                <Icone name="chevron-right" size={16} color={cores.textOnPrimary} style={{ marginLeft: espacamento.xs }} />
              </Pressable>
            ) : null}

            {/* Desliza para terminar (só em curso): o mesmo botão circular com seta
                que existia para mostrar o cartão, agora arrastado para a direita. */}
            {fase === FASE.EM_CURSO ? (
              <View
                style={styles.pistaTerminar}
                onLayout={e => {
                  const curso = Math.max(0, e.nativeEvent.layout.width - PISTA_BOTAO - 2 * PISTA_MARGEM);
                  cursoDeslizeRef.current = curso;
                  setCursoDeslize(curso);
                }}
                accessible
                accessibilityRole="adjustable"
                accessibilityLabel="Desliza para a direita para terminar a actividade"
                accessibilityActions={[{ name: 'activate', label: 'Terminar actividade' }]}
                onAccessibilityAction={() => terminarRef.current?.()}>
                <Animated.Text
                  style={[
                    styles.pistaTexto,
                    { opacity: deslizeX.interpolate({ inputRange: [0, Math.max(1, cursoDeslize * 0.6)], outputRange: [1, 0], extrapolate: 'clamp' }) },
                  ]}
                  numberOfLines={1}>
                  Desliza para terminar
                </Animated.Text>
                <Animated.View
                  style={[styles.botaoDeslize, { transform: [{ translateX: deslizeX }] }]}
                  {...gestoTerminar.panHandlers}>
                  <Icone name="arrow-right" size={22} color={cores.primaryText} />
                </Animated.View>
              </View>
            ) : null}
          </>
        ) : null}
      </View>

      {/* Folha inferior (PRONTO / EM_CURSO): barra recolhida + opções ao subir. */}
      {fase !== FASE.CONCLUIDA ? (
        <Animated.View
          style={[
            styles.folha,
            { height: progresso.interpolate({ inputRange: [0, 1], outputRange: [ALTURA_BARRA, alturaFolha] }) },
          ]}
          {...gesto.panHandlers}>
          {/* Recolhida: [tipo | Banzelar]  puxador  [Kukulo-kukulo | lixo] */}
          <Animated.View
            style={[
              styles.barraInferior,
              { opacity: progresso.interpolate({ inputRange: [0, 0.5], outputRange: [1, 0], extrapolate: 'clamp' }) },
            ]}
            pointerEvents={painelAberto ? 'none' : 'auto'}>
            {fase === FASE.PRONTO ? (
              <SelectActividade
                valor={tipo}
                opcoes={TIPOS.map(t => ({ valor: t.chave, label: t.label, icon: t.icon }))}
                onChange={setTipo}
                style={styles.larguraBotao}
              />
            ) : (
              <Pressable
                style={[styles.botaoBarra, pausada ? styles.botaoComecar : styles.botaoBanzelar]}
                onPress={alternarPausa}
                accessibilityRole="button"
                accessibilityLabel={pausada ? TEXTOS.retomar : TEXTOS.pausar}>
                <Text style={styles.botaoBarraTexto} numberOfLines={1}>{pausada ? TEXTOS.retomar : TEXTOS.pausar}</Text>
              </Pressable>
            )}

            <Pressable
              onPress={alternarPainel}
              hitSlop={10}
              style={styles.puxadorCentro}
              accessibilityRole="button"
              accessibilityLabel="Abrir opções">
              <Icone name="arrow-up" size={22} color={cores.textPrimary} />
              <View style={styles.pontinhos}>
                <View style={styles.pontinho} />
                <View style={styles.pontinho} />
                <View style={styles.pontinho} />
              </View>
            </Pressable>

            {fase === FASE.PRONTO ? (
              <Pressable
                style={[styles.botaoBarra, styles.botaoComecar]}
                onPress={comecar}
                accessibilityRole="button"
                accessibilityLabel="Começar actividade">
                <Text style={styles.botaoBarraTexto} numberOfLines={1}>{TEXTOS.comecar}</Text>
              </Pressable>
            ) : (
              <View style={[styles.larguraBotao, styles.accoesFim]}>
                <Pressable
                  onPress={descartar}
                  hitSlop={10}
                  style={styles.iconeBarra}
                  accessibilityRole="button"
                  accessibilityLabel="Descartar actividade">
                  <Icone name="trash-2" size={26} color={cores.textPrimary} />
                </Pressable>
              </View>
            )}
          </Animated.View>

          {/* Aberta: seta para baixo + lista de opções. */}
          <Animated.View
            style={[
              styles.opcoesFolha,
              { opacity: progresso.interpolate({ inputRange: [0.5, 1], outputRange: [0, 1], extrapolate: 'clamp' }) },
            ]}
            pointerEvents={painelAberto ? 'auto' : 'none'}>
            <Pressable
              onPress={alternarPainel}
              hitSlop={10}
              style={styles.puxadorTopo}
              accessibilityRole="button"
              accessibilityLabel="Fechar opções">
              <View style={styles.pontinhos}>
                <View style={styles.pontinho} />
                <View style={styles.pontinho} />
                <View style={styles.pontinho} />
              </View>
              <Icone name="arrow-down" size={22} color={cores.textPrimary} />
            </Pressable>

            <ScrollView
              onScroll={e => {
                scrollYRef.current = e.nativeEvent.contentOffset.y;
              }}
              scrollEventThrottle={16}
              bounces={false}
              showsVerticalScrollIndicator={false}
              contentContainerStyle={styles.opcoesLista}>
              <OpcaoFolha
                estilos={styles}
                icone={{ set: 'materialCommunity', name: 'map-marker-path' }}
                titulo="Partilhar localização"
                subtitulo="Partilhe sua localização em tempo real"
                cor={cores.textPrimary}
                onPress={() => {
                  animarPainel(false);
                  partilharLocalizacao();
                }}
              />
              <OpcaoFolha
                estilos={styles}
                icone={{ name: 'pause-circle' }}
                titulo="Pausa automática"
                subtitulo={preferencias.pausaAutomatica ? 'Activado' : 'Desactivado'}
                cor={cores.textPrimary}
                onPress={() => alternarPreferencia('pausaAutomatica')}
              />
              <OpcaoFolha
                estilos={styles}
                icone={{ name: 'volume-2' }}
                titulo="Dicas em áudio"
                subtitulo={preferencias.dicasAudio ? 'Activado' : 'Desactivado'}
                cor={cores.textPrimary}
                onPress={() => alternarPreferencia('dicasAudio')}
              />
              <OpcaoFolha
                estilos={styles}
                icone={{ name: 'lock' }}
                titulo="Bloqueio de ecrã"
                subtitulo={preferencias.bloqueioEcra ? 'Activado' : 'Desactivado'}
                cor={cores.textPrimary}
                onPress={() => alternarPreferencia('bloqueioEcra')}
              />
              <OpcaoFolha
                estilos={styles}
                icone={{ set: 'materialCommunity', name: 'chart-box-outline' }}
                titulo="Segmentação"
                subtitulo={preferencias.segmentacao ? 'Activado' : 'Desactivado'}
                cor={cores.textPrimary}
                onPress={() => alternarPreferencia('segmentacao')}
              />
            </ScrollView>
          </Animated.View>
        </Animated.View>
      ) : null}
      </View>
      )}
    </View>
  );
}

// Linha da folha de opções: ícone, título e estado/descrição por baixo.
function OpcaoFolha({ estilos, icone, titulo, subtitulo, cor, onPress }) {
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [estilos.opcaoLinha, pressed && { opacity: 0.6 }]}
      accessibilityRole="button"
      accessibilityLabel={`${titulo}: ${subtitulo}`}>
      <View style={estilos.opcaoIcone}>
        <Icone set={icone.set} name={icone.name} size={28} color={cor} />
      </View>
      <View style={estilos.opcaoTextos}>
        <Text style={estilos.opcaoTitulo}>{titulo}</Text>
        <Text style={estilos.opcaoSubtitulo}>{subtitulo}</Text>
      </View>
    </Pressable>
  );
}

const criarEstilos = (cores) => StyleSheet.create({
  mapaArea: { flex: 1 },
  mapa: { flex: 1, borderRadius: 0 },

  topo: { position: 'absolute', top: espacamento.md, left: espacamento.lg, right: espacamento.lg, alignItems: 'center' },
  estadoPilula: {
    flexDirection: 'row', alignItems: 'center', backgroundColor: cores.surface,
    paddingHorizontal: espacamento.md, paddingVertical: espacamento.xs + 2, borderRadius: raio.full,
  },
  estadoPonto: { width: 7, height: 7, borderRadius: raio.full, backgroundColor: cores.primary, marginRight: espacamento.sm },
  estadoPontoPausada: { backgroundColor: cores.textMuted },
  estadoTexto: { color: cores.textSecondary },
  avisoBanner: {
    flexDirection: 'row', alignItems: 'center', alignSelf: 'stretch', backgroundColor: cores.surface,
    borderWidth: 1, borderRadius: raio.md, paddingHorizontal: espacamento.md,
    paddingVertical: espacamento.sm, marginTop: espacamento.sm,
  },
  avisoTexto: { color: cores.textSecondary, marginLeft: espacamento.sm, flex: 1 },

  // Cartão pequeno (antes 138dp de largura, com texto grande).
  cartaoStats: {
    position: 'absolute', left: espacamento.lg, top: '16%', width: LARGURA_CARTAO,
    backgroundColor: cores.primary, borderRadius: raio.md,
    paddingTop: espacamento.sm, paddingBottom: espacamento.sm, paddingHorizontal: espacamento.sm + 2,
    alignItems: 'flex-start',
  },
  ocultarBotao: { alignSelf: 'flex-end', marginBottom: 2 },
  statBloco: { marginBottom: espacamento.sm },
  statValor: { fontFamily: tipografia.fontFamily.bold, fontSize: 18, lineHeight: 22, color: cores.textOnPrimary },
  statLabel: { fontFamily: tipografia.fontFamily.regular, fontSize: 10.5, lineHeight: 13, color: cores.textOnPrimary, opacity: 0.85 },
  divisor: { height: 1, width: '100%', backgroundColor: cores.textOnPrimary, opacity: 0.4, marginBottom: espacamento.xs },
  gpsTexto: { fontFamily: tipografia.fontFamily.bold, fontSize: 13, lineHeight: 17 },

  // Pílula compacta (aparece quando o cartão está oculto).
  pilulaStats: {
    position: 'absolute', left: espacamento.lg, top: '16%', flexDirection: 'row', alignItems: 'center',
    backgroundColor: cores.primary, borderRadius: raio.full,
    paddingVertical: espacamento.xs + 2, paddingLeft: espacamento.md, paddingRight: espacamento.sm,
  },
  pilulaValor: { fontFamily: tipografia.fontFamily.bold, fontSize: 14, lineHeight: 18, color: cores.textOnPrimary },
  pilulaSeparador: { width: 1, height: 12, backgroundColor: cores.textOnPrimary, opacity: 0.5, marginHorizontal: espacamento.sm },

  // Pista "desliza para terminar" e o botão circular com seta.
  pistaTerminar: {
    position: 'absolute', left: espacamento.lg, right: espacamento.lg, bottom: espacamento.lg,
    height: PISTA_BOTAO + 2 * PISTA_MARGEM, borderRadius: raio.full, backgroundColor: 'transparent',
    justifyContent: 'center', paddingHorizontal: PISTA_MARGEM,
  },
  pistaTexto: {
    position: 'absolute', left: 0, right: 0, textAlign: 'center', paddingLeft: PISTA_BOTAO,
    fontFamily: tipografia.fontFamily.bold, fontSize: 14, color: cores.textSecondary,
  },
  botaoDeslize: {
    width: PISTA_BOTAO, height: PISTA_BOTAO, borderRadius: raio.full,
    borderWidth: 2, borderColor: cores.primaryText, backgroundColor: 'transparent',
    alignItems: 'center', justifyContent: 'center',
  },

  // O corpo (mapa + folha) é o contentor da folha, que fica colada ao fundo.
  corpoEcra: { flex: 1 },
  folha: {
    position: 'absolute', left: 0, right: 0, bottom: 0, overflow: 'hidden',
    ...estiloFolha(cores), // mesmo fundo/cantos de "Explorar" e das outras folhas
  },
  // Barra recolhida - ocupa o topo da folha.
  barraInferior: {
    position: 'absolute', top: 0, left: 0, right: 0, height: ALTURA_BARRA,
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: espacamento.lg,
  },
  larguraBotao: { width: '40%' },
  accoesFim: { flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end' },
  iconeBarra: { width: 44, height: 40, alignItems: 'center', justifyContent: 'center' },
  botaoBarra: { height: 40, width: '40%', borderRadius: raio.sm, paddingHorizontal: espacamento.md, justifyContent: 'center' },
  botaoBarraTexto: { fontFamily: tipografia.fontFamily.bold, fontSize: 15, color: cores.textOnPrimary },
  botaoBanzelar: { backgroundColor: cores.primary },
  // Vermelho da marca nos dois temas (`success` agora é neutro: preto/branco).
  botaoComecar: { backgroundColor: cores.primary },

  // Folha aberta.
  opcoesFolha: { ...StyleSheet.absoluteFillObject },
  puxadorTopo: { alignItems: 'center', justifyContent: 'center', paddingTop: espacamento.sm, paddingBottom: espacamento.xs },
  opcoesLista: { paddingHorizontal: espacamento.xl, paddingBottom: espacamento.lg },
  opcaoLinha: { flexDirection: 'row', alignItems: 'center', paddingVertical: espacamento.sm + 2 },
  opcaoIcone: { width: 44, alignItems: 'center', justifyContent: 'center', marginRight: espacamento.md },
  opcaoTextos: { flex: 1 },
  opcaoTitulo: { fontFamily: tipografia.fontFamily.bold, fontSize: 17, lineHeight: 22, color: cores.textPrimary },
  opcaoSubtitulo: { fontFamily: tipografia.fontFamily.regular, fontSize: 13, lineHeight: 18, color: cores.textPrimary },

  puxadorCentro: { alignItems: 'center', justifyContent: 'center', paddingHorizontal: espacamento.sm },
  pontinhos: { alignItems: 'center', marginTop: 1 },
  pontinho: { width: 3, height: 3, borderRadius: raio.full, backgroundColor: cores.textPrimary, marginVertical: 1, opacity: 0.85 },

});
