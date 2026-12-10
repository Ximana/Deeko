import React, { useCallback, useDeferredValue, useMemo, useState } from 'react';
import { View, ScrollView, StyleSheet, Pressable, Keyboard, ActivityIndicator } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  Texto as Text,
  Avatar,
  Selo,
  Chip,
  ItemLista,
  LogoMarca,
  BotaoIcone,
  Botao,
  CampoPesquisa,
  EstadoVazio,
} from '../../components';
import { espacamento, tipografia } from '../../theme';
import { useTema } from '../../context/ContextoTema';
import { useAutenticacao } from '../../context/ContextoAutenticacao';
import { usePublicacoes } from '../../context/ContextoPublicacoes';
import { ROTAS } from '../../navigation/rotas';
import {
  clubes as clubesExemplo,
  eventos as eventosExemplo,
  actividades as actividadesExemplo,
  obterParceiro,
  CATEGORIAS_PARCEIRO,
} from '../../utils/dadosSimulados';
import { obterClubesComEstado } from '../../utils/clubes';
import { obterEventosComEstado } from '../../utils/eventos';
import useListaActividades from '../../utils/useListaActividades';
import {
  pesquisarLocal, fundirGrupos, dividirTermos, consultaValida, contagensConhecidas, CATEGORIAS_PESQUISA, ROTULO_TIPO_ACTIVIDADE, LIMITE_TUDO,
} from '../../utils/pesquisa';
import { pesquisar as pesquisarDemo } from '../../utils/pesquisaDemo';
import { usePesquisaGlobal } from '../../utils/usePesquisaGlobal';
import {
  obterPesquisasRecentes, adicionarPesquisaRecente, removerPesquisaRecente, limparPesquisasRecentes,
} from '../../utils/pesquisasRecentes';
import { formatarDistancia } from '../../utils/formatosActividade';

/**
 * Pesquisa (Fase 14). Contas reais: pessoas, publicações públicas, desafios, Matanga, eventos e Fezada vêm do SERVIDOR (Function
 * `pesquisar`: respeita bloqueios e privacidade); o que nunca se indexa pesquisa-se aqui - as publicações do feed (incluem as de
 * amigos) e as actividades do próprio. Demonstração: motor simulado. As pesquisas recentes ficam no telemóvel.
 */

// Em "Tudo" mostra-se só um bom punhado por secção; "Ver todos" abre o separador.
const LIMITE_POR_SECCAO = 3;

// Ordem e títulos das secções de resultados. `categoria` é o separador que
// o "Ver todos" abre.
const SECCOES = [
  { grupo: 'pessoas', titulo: 'Pessoas', categoria: 'PESSOAS' },
  { grupo: 'publicacoes', titulo: 'Publicações', categoria: 'PUBLICACOES' },
  { grupo: 'desafios', titulo: 'Babulo', categoria: 'BABULO' },
  { grupo: 'clubes', titulo: 'Matanga', categoria: 'MATANGA' },
  { grupo: 'eventos', titulo: 'Eventos', categoria: 'EVENTOS' },
  { grupo: 'parceiros', titulo: 'Parceiros', categoria: 'FEZADA' },
  { grupo: 'recompensas', titulo: 'Recompensas', categoria: 'FEZADA' },
  { grupo: 'actividades', titulo: 'As minhas actividades', categoria: 'ACTIVIDADES' },
];

const formatarDataCurta = valor =>
  (valor == null ? '' : new Date(valor).toLocaleDateString('pt-PT', { day: '2-digit', month: 'short' }));

export default function EcraPesquisa({ navigation }) {
  const { cores } = useTema();
  const styles = useMemo(() => criarEstilos(cores), [cores]);
  const insets = useSafeAreaInsets();
  const { utilizador, eDemo } = useAutenticacao();
  const { publicacoes } = usePublicacoes();

  const [consulta, setConsulta] = useState('');
  const [categoria, setCategoria] = useState('TUDO');
  const [recentes, setRecentes] = useState([]);

  // Só a demonstração tem Matangas e eventos locais; nas contas reais vêm do servidor.
  const [clubes, setClubes] = useState(eDemo ? clubesExemplo : []);
  const [eventos, setEventos] = useState(eDemo ? eventosExemplo : []);

  // Recarrega sempre que o ecrã volta ao foco (reflecte entradas em clubes/inscrições em eventos e as pesquisas recentes).
  useFocusEffect(
    useCallback(() => {
      let activo = true;
      const fontes = eDemo
        ? [obterClubesComEstado(clubesExemplo), obterEventosComEstado(eventosExemplo)]
        : [Promise.resolve([]), Promise.resolve([])];
      Promise.all([...fontes, obterPesquisasRecentes()]).then(([c, e, r]) => {
        if (!activo) {return;}
        setClubes(c);
        setEventos(e);
        setRecentes(r);
      });
      return () => {
        activo = false;
      };
    }, [eDemo]),
  );

  // Actividades do próprio utilizador (a mesma lista do Perfil > Actividades: servidor + o que ainda está por enviar). Nunca se
  // indexam no servidor. Os exemplos que vêm com a app só existem na demonstração.
  const { itens: minhasActividades } = useListaActividades({ tipo: 'TODAS' });
  const actividades = useMemo(
    () => (eDemo ? [...minhasActividades, ...actividadesExemplo] : minhasActividades).sort((a, b) => new Date(b.data) - new Date(a.data)),
    [minhasActividades, eDemo],
  );

  // O campo continua fluido ao escrever; a lista acompanha logo a seguir.
  const consultaDiferida = useDeferredValue(consulta);
  const temTermos = dividirTermos(consultaDiferida).length > 0;
  const mostrarSeparadores = consulta.trim().length > 0;
  const pesquisavel = consultaValida(consultaDiferida);

  // ----- contas reais: servidor + o que só se pesquisa no telemóvel -----
  const catServidor = eDemo ? null : CATEGORIAS_PESQUISA.find(c => c.id === categoria)?.servidor ?? null;
  const remoto = usePesquisaGlobal({ consulta: consultaDiferida, categoria: catServidor, activo: !eDemo });
  const local = useMemo(
    () => (eDemo ? { publicacoes: [], actividades: [] } : pesquisarLocal({ consulta: consultaDiferida, publicacoes, actividades })),
    [eDemo, consultaDiferida, publicacoes, actividades],
  );

  const demo = useMemo(
    () => (eDemo ? pesquisarDemo({ consulta: consultaDiferida, dados: { utilizadorId: utilizador?.id, publicacoes, clubes, eventos, actividades } }) : null),
    [eDemo, consultaDiferida, utilizador?.id, publicacoes, clubes, eventos, actividades],
  );

  const grupos = eDemo ? demo.grupos : fundirGrupos(remoto.grupos, local);
  const contagem = eDemo ? demo.contagem : contagensConhecidas({ porCategoria: remoto.porCategoria, local });

  const gruposDaCategoria = CATEGORIAS_PESQUISA.find(c => c.id === categoria)?.grupos;
  const seccoes = SECCOES.filter(s => (gruposDaCategoria ? gruposDaCategoria.includes(s.grupo) : true) && (grupos[s.grupo]?.length ?? 0) > 0);
  const totalVisivel = seccoes.reduce((soma, s) => soma + grupos[s.grupo].length, 0);
  const aProcurar = !eDemo && catServidor !== null && remoto.estado === 'A_PROCURAR';
  const comErro = !eDemo && catServidor !== null && remoto.estado === 'ERRO';

  // ----- acções -----
  const aoMudarTexto = texto => {
    setConsulta(texto);
    if (texto.trim().length === 0) {setCategoria('TUDO');} // ao limpar, volta a "Tudo"
  };

  const guardarRecente = useCallback(() => {
    if (consultaValida(consulta)) {adicionarPesquisaRecente(consulta).then(setRecentes);}
  }, [consulta]);

  const abrir = (rota, params) => {
    Keyboard.dismiss();
    guardarRecente();
    navigation.navigate(rota, params);
  };

  const usarRecente = termo => {
    setConsulta(termo);
    setCategoria('TUDO');
  };

  // ----- linhas de resultado -----
  const renderItem = (grupo, item) => {
    switch (grupo) {
      case 'pessoas': {
        const km = item.kmTotais > 0 ? `${formatarDistancia(item.kmTotais)} Km` : null;
        const detalhe = item.nivel
          ? `Nível ${item.nivel}${item.mutuos != null ? ` · ${item.mutuos} amigos em comum` : ''}`
          : item.posicao
            ? `${item.posicao}.º no ranking · ${item.pontos} pontos`
            : [item.cidade, km].filter(Boolean).join(' · ') || 'Comunidade Deeko';
        return (
          <ItemLista
            key={item.id}
            left={<Avatar nome={item.nome} uri={item.avatarUrl} size={44} />}
            title={item.nome}
            subtitle={detalhe}
            right={
              item.relacao === 'AMIGO' ? <Selo label="Amigo" tone="primary" /> : item.relacao === 'PEDIDO' ? <Selo label="Pedido" tone="neutral" /> : null
            }
            showChevron
            onPress={() => abrir(ROTAS.PERFIL_UTILIZADOR, { id: item.id })}
          />
        );
      }
      case 'publicacoes': {
        const resumo = [item.local, item.descricao ?? item.desafioTitulo].filter(Boolean).join(' · ');
        return (
          <ItemLista
            key={item.id}
            left={<Avatar nome={item.utilizador.nome} uri={item.utilizador.avatarUrl} size={44} />}
            title={item.utilizador.nome}
            subtitle={resumo}
            right={item.distanciaKm != null ? <Selo label={`${formatarDistancia(item.distanciaKm)} Km`} tone="neutral" /> : <Selo label="Dica" tone="neutral" />}
            showChevron
            onPress={() => abrir(ROTAS.PUBLICACAO, { id: item.id })}
          />
        );
      }
      case 'desafios': {
        const doServidor = item.fimMs !== undefined;
        const percentagem = doServidor ? null : Math.min(100, Math.round((item.progresso / item.meta) * 100));
        const subtitulo = doServidor
          ? [item.descricao, item.fimMs ? `Termina a ${formatarDataCurta(item.fimMs)}` : null].filter(Boolean).join(' · ')
          : `${percentagem}% · ${item.diasRestantes} dias restantes`;
        return (
          <ItemLista
            key={item.id}
            title={item.titulo}
            subtitle={subtitulo}
            right={doServidor ? null : <Selo label={item.aInscrito ? 'Inscrito' : 'Por participar'} tone={item.aInscrito ? 'neutral' : 'primary'} />}
            showChevron
            onPress={() => abrir(ROTAS.DETALHE_DESAFIO, { id: item.id })}
          />
        );
      }
      case 'clubes':
        return (
          <ItemLista
            key={item.id}
            title={item.nome}
            subtitle={`${ROTULO_TIPO_ACTIVIDADE[item.tipo] ?? item.tipo ?? 'Matanga'} · ${item.membros} ${item.membros === 1 ? 'kamone' : 'kamones'}`}
            right={item.aMembro ? <Selo label="Kamone" tone="primary" /> : item.privada ? <Selo label="Privada" tone="neutral" /> : null}
            showChevron
            onPress={() => abrir(ROTAS.DETALHE_CLUBE, { id: item.id })}
          />
        );
      case 'eventos':
        return (
          <ItemLista
            key={item.id}
            title={item.titulo}
            subtitle={[formatarDataCurta(item.dataMs ?? item.data), item.local].filter(Boolean).join(' · ')}
            right={item.inscrito ? <Selo label="Inscrito" tone="primary" /> : null}
            showChevron
            onPress={() => abrir(ROTAS.DETALHE_EVENTO, { id: item.id })}
          />
        );
      case 'parceiros':
        return (
          <ItemLista
            key={item.id}
            left={<LogoMarca marca={item} size={44} />}
            title={item.nome}
            subtitle={CATEGORIAS_PARCEIRO[item.categoria]?.rotulo ?? item.categoria ?? undefined}
            right={<Selo label="Ver ofertas" tone="neutral" />}
            showChevron
            onPress={() => abrir(ROTAS.DETALHE_PARCEIRO, { id: item.id })}
          />
        );
      case 'recompensas':
        return (
          <ItemLista
            key={item.id}
            left={<LogoMarca marca={obterParceiro(item.parceiroId) ?? { nome: item.parceiro ?? item.titulo }} size={44} />}
            title={item.titulo}
            subtitle={item.parceiro ?? CATEGORIAS_PARCEIRO[item.categoria]?.rotulo ?? undefined}
            right={<Selo label={`${item.pontosNecessarios} pts`} tone="primary" />}
            showChevron
            onPress={() => abrir(ROTAS.DETALHE_RECOMPENSA, { id: item.id })}
          />
        );
      case 'actividades':
        return (
          <ItemLista
            key={item.id}
            title={item.titulo}
            subtitle={`${formatarDistancia(item.distanciaKm)} Km · ${formatarDataCurta(item.data)}`}
            showChevron
            onPress={() => abrir(ROTAS.DETALHE_ACTIVIDADE, { id: item.id })}
          />
        );
      default:
        return null;
    }
  };

  // ----- corpo -----
  const listaDeSeccoes = seccoes.map(seccao => {
    const itens = grupos[seccao.grupo];
    const visiveis = categoria === 'TUDO' ? itens.slice(0, LIMITE_POR_SECCAO) : itens;
    const temMais = categoria === 'TUDO' && itens.length > LIMITE_POR_SECCAO;
    // Na vista «Tudo» o servidor devolve no máximo LIMITE_TUDO por secção: aí o número exacto não se sabe.
    const numero = !eDemo && categoria === 'TUDO' && itens.length >= LIMITE_TUDO && seccao.grupo !== 'actividades' ? `${itens.length}+` : itens.length;
    return (
      <View key={seccao.grupo} style={styles.bloco}>
        <View style={styles.tituloLinha}>
          <View style={styles.tituloTextos}>
            <Text style={[tipografia.h3, styles.tituloSeccao]}>{seccao.titulo}</Text>
            <Text style={[tipografia.caption, styles.contagem]}>{numero}</Text>
          </View>
          {temMais ? (
            <Pressable onPress={() => setCategoria(seccao.categoria)} hitSlop={8} accessibilityRole="button" accessibilityLabel={`Ver todos os resultados de ${seccao.titulo}`}>
              <Text style={[tipografia.caption, styles.accao]}>Ver todos</Text>
            </Pressable>
          ) : null}
        </View>
        {visiveis.map(item => renderItem(seccao.grupo, item))}
      </View>
    );
  });

  let corpo;
  if (!temTermos) {
    // Campo vazio: as pesquisas recentes (guardadas no telemóvel), se houver.
    corpo = recentes.length > 0 ? (
      <View style={styles.bloco}>
        <View style={styles.tituloLinha}>
          <Text style={[tipografia.h3, styles.tituloSeccao]}>Pesquisas recentes</Text>
          <Pressable onPress={() => limparPesquisasRecentes().then(setRecentes)} hitSlop={8} accessibilityRole="button" accessibilityLabel="Limpar pesquisas recentes">
            <Text style={[tipografia.caption, styles.accao]}>Limpar</Text>
          </Pressable>
        </View>
        {recentes.map(termo => (
          <ItemLista
            key={termo}
            title={termo}
            left={<BotaoIcone name="clock" accessibilityLabel={`Pesquisar ${termo}`} onPress={() => usarRecente(termo)} />}
            right={<BotaoIcone name="x" accessibilityLabel={`Remover ${termo} das pesquisas recentes`} onPress={() => removerPesquisaRecente(termo).then(setRecentes)} />}
            onPress={() => usarRecente(termo)}
          />
        ))}
      </View>
    ) : null;
  } else if (!eDemo && !pesquisavel && totalVisivel === 0) {
    corpo = <Text style={[tipografia.body, styles.dica]}>Escreve pelo menos 2 letras para pesquisar.</Text>;
  } else if (totalVisivel === 0 && aProcurar) {
    corpo = (
      <View style={styles.aProcurar} accessibilityLiveRegion="polite">
        <ActivityIndicator color={cores.primaryText} />
        <Text style={[tipografia.body, styles.dica]}>A procurar…</Text>
      </View>
    );
  } else if (totalVisivel === 0 && comErro) {
    corpo = (
      <EstadoVazio
        icon="wifi-off"
        title="Não foi possível pesquisar"
        description={remoto.mensagemErro}
        action={<Botao title="Tentar de novo" variant="secondary" size="sm" fullWidth={false} onPress={remoto.repetir} />}
      />
    );
  } else if (totalVisivel === 0) {
    corpo = (
      <EstadoVazio
        icon="search"
        title="Sem resultados"
        description={`Não encontrámos nada para "${consultaDiferida.trim()}". Experimenta outras palavras ou outro separador.`}
      />
    );
  } else {
    corpo = (
      <>
        {listaDeSeccoes}
        {aProcurar ? (
          <View style={styles.aProcurar} accessibilityLiveRegion="polite">
            <ActivityIndicator color={cores.primaryText} />
            <Text style={[tipografia.caption, styles.dica]}>A procurar mais…</Text>
          </View>
        ) : null}
        {comErro ? (
          <View style={styles.aviso}>
            <Text style={[tipografia.bodySmall, { color: cores.textSecondary }]}>{remoto.mensagemErro}</Text>
            <Pressable onPress={remoto.repetir} hitSlop={8} accessibilityRole="button" accessibilityLabel="Tentar pesquisar de novo">
              <Text style={[tipografia.caption, styles.accao]}>Tentar de novo</Text>
            </Pressable>
          </View>
        ) : null}
      </>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: cores.background }}>
      <View style={[styles.topo, { paddingTop: insets.top + espacamento.sm }]}>
        <BotaoIcone name="chevron-left" onPress={() => navigation.goBack()} accessibilityLabel="Voltar" style={styles.voltar} />
        <CampoPesquisa
          value={consulta}
          onChangeText={aoMudarTexto}
          onSubmit={guardarRecente}
          placeholder="Pesquisar"
          autoFocus
        />
      </View>

      {mostrarSeparadores ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          style={styles.chipsScroll}
          contentContainerStyle={styles.chips}>
          {CATEGORIAS_PESQUISA.map(cat => (
            <Chip
              key={cat.id}
              label={cat.id !== 'TUDO' && contagem[cat.id] > 0 && temTermos ? `${cat.rotulo} · ${contagem[cat.id]}` : cat.rotulo}
              activo={categoria === cat.id}
              onPress={() => setCategoria(cat.id)}
            />
          ))}
        </ScrollView>
      ) : null}

      <ScrollView
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.conteudo}>
        {corpo}
      </ScrollView>
    </View>
  );
}

const criarEstilos = (cores) => StyleSheet.create({
  topo: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: espacamento.lg,
    paddingBottom: espacamento.sm,
    backgroundColor: cores.background,
  },
  voltar: { marginRight: espacamento.sm },
  chipsScroll: { flexGrow: 0, flexShrink: 0 },
  chips: { paddingHorizontal: espacamento.lg, paddingVertical: espacamento.sm, alignItems: 'center' },
  conteudo: { paddingHorizontal: espacamento.lg, paddingTop: espacamento.sm, paddingBottom: espacamento.xxxl },
  bloco: { marginBottom: espacamento.lg },
  // O título e a contagem são textos IRMÃOS (antes a contagem estava dentro do título: com alturas de linha diferentes
  // o Android cortava o topo das letras). A altura de linha mais folgada e o paddingTop dão espaço aos acentos/ascendentes
  // da Manrope, e a linha tem altura mínima para nunca ficar apertada.
  tituloLinha: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 34, marginBottom: espacamento.xs },
  tituloTextos: { flexDirection: 'row', alignItems: 'center', flexShrink: 1 },
  tituloSeccao: { lineHeight: 28, paddingTop: 3 },
  contagem: { color: cores.textSecondary, marginLeft: espacamento.xs },
  accao: { color: cores.primaryText, fontFamily: tipografia.fontFamily.bold },
  dica: { color: cores.textSecondary, textAlign: 'center', marginTop: espacamento.md },
  aProcurar: { alignItems: 'center', paddingVertical: espacamento.lg },
  aviso: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: espacamento.sm },
});