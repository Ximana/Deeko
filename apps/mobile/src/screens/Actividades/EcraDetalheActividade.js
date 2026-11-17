import React, { useState, useCallback } from 'react';
import { View, Share, Alert, Pressable, ActivityIndicator } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Cabecalho, ResumoActividade, Icone, Texto as Text, Botao } from '../../components';
import { useTema } from '../../context/ContextoTema';
import { useAutenticacao } from '../../context/ContextoAutenticacao';
import { useActividadeEmCurso } from '../../context/ContextoActividadeEmCurso';
import { useActividades } from '../../context/ContextoActividades';
import { obterActividadeCompleta } from '../../services/actividades/consultas';
import { ligacaoDePartilha } from '../../services/partilha';
import { historicoLegadoParaApp } from '../../services/actividades/migracao';
import { actividades as actividadesExemplo, percursoExemplo } from '../../utils/dadosSimulados';
import { formatarDataHora, formatarDistancia } from '../../utils/formatosActividade';
import {
  velocidadeMediaKmH as calcularVelocidadeMediaKmH,
  velocidadeMaximaKmH as calcularVelocidadeMaximaKmH,
  elevacaoGanho as calcularElevacaoGanho,
  estimarCalorias,
} from '../../utils/metricasActividade';
import { calcularSplits } from '../../utils/splitsActividade';

/**
 * Detalhe de uma actividade (Fase 3: lido do telemóvel/Firestore, ver `obterActividadeCompleta`).
 * Mostra logo o que já há (cache + polilinha) e completa com o percurso inteiro quando chega.
 * Pode eliminar a actividade (cabeçalho). Antes: Detalhe de uma actividade antiga (vem do histórico do Perfil e das listas
 * de actividades). Usa o MESMO `ResumoActividade` da fase "Actividade
 * concluída" de "Pra cima deles": mapa em cima, folha com estatísticas e
 * parciais por baixo - só muda o título, a data e o botão ("Partilhar").
 */
export default function EcraDetalheActividade({ navigation, route }) {
  const { cores } = useTema();
  const { utilizador } = useAutenticacao();
  const { preferencias } = useActividadeEmCurso();
  const { id } = route.params ?? {};
  const { uid, eDemo, eliminar } = useActividades();
  const [dados, setDados] = useState(null); // { actividade, percurso, completo }
  const [estado, setEstado] = useState('a-carregar'); // a-carregar | ok | nao-encontrada | erro
  const [aEliminar, setAEliminar] = useState(false);
  const exemplo = actividadesExemplo.find(a => a.id === id);

  useFocusEffect(
    useCallback(() => {
      let activo = true;
      setEstado('a-carregar');
      (async () => {
        try {
          if (eDemo) {
            // Demo: o que está neste telemóvel, o histórico antigo (só leitura) e os exemplos.
            const antigas = await historicoLegadoParaApp('demo');
            const legado = antigas.find(a => a.id === id);
            if (legado) {
              if (activo) {
                setDados({ actividade: legado, percurso: legado.pontosPercurso, completo: true });
                setEstado('ok');
              }
              return;
            }
          }
          if (exemplo && !uid) {
            if (activo) setEstado('ok');
            return;
          }
          await obterActividadeCompleta(uid ?? 'demo', id, parcial => {
            if (!activo) return;
            setDados(parcial);
            setEstado('ok');
          });
        } catch (erro) {
          if (!activo) return;
          if (erro?.code === 'app/actividade-nao-encontrada' || exemplo) setEstado(exemplo ? 'ok' : 'nao-encontrada');
          else setEstado(prev => (prev === 'ok' ? prev : 'erro')); // sem rede e sem cache: nada a mostrar
        }
      })();
      return () => {
        activo = false;
      };
    }, [id, uid, eDemo, exemplo]),
  );

  if (estado === 'a-carregar' && !dados) {
    return (
      <View style={{ flex: 1, backgroundColor: cores.background }}>
        <Cabecalho title="Detalhe da actividade" onBack={() => navigation.goBack()} />
        <ActivityIndicator style={{ marginTop: 48 }} color={cores.primaryText} />
      </View>
    );
  }
  if ((estado === 'nao-encontrada' || estado === 'erro') && !dados) {
    return (
      <View style={{ flex: 1, backgroundColor: cores.background }}>
        <Cabecalho title="Detalhe da actividade" onBack={() => navigation.goBack()} />
        <View style={{ padding: 24, alignItems: 'center' }}>
          <Text style={{ textAlign: 'center', marginBottom: 16 }}>
            {estado === 'erro'
              ? 'Não foi possível carregar esta actividade. Verifica a ligação e tenta de novo.'
              : 'Esta actividade já não existe.'}
          </Text>
          <Botao title="Voltar" onPress={() => navigation.goBack()} />
        </View>
      </View>
    );
  }

  const actividadeReal = dados?.actividade ?? null;
  const actividade = actividadeReal ?? exemplo ?? actividadesExemplo[0];
  const podeEliminar = !!actividadeReal && !String(actividadeReal.id).startsWith('demo-legado-');

  const confirmarEliminar = () => {
    Alert.alert(
      'Eliminar actividade?',
      'Os pontos ganhos com ela serão retirados e não é possível desfazer.',
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Eliminar',
          style: 'destructive',
          onPress: async () => {
            setAEliminar(true);
            try {
              await eliminar(actividadeReal);
              navigation.goBack();
            } catch (erro) {
              setAEliminar(false);
              Alert.alert('Não foi possível eliminar', 'Tenta de novo daqui a pouco.');
            }
          },
        },
      ],
    );
  };

  // A rota de amostra (`percursoExemplo`, em Luanda) só é usada nas
  // actividades de DEMONSTRAÇÃO (`actividadeReal` vazio) - nunca numa
  // actividade real sem pontos de GPS, que mostra "Sem percurso registado".
  const pontosReais = dados?.percurso ?? actividade.pontosPercurso;
  const temPercursoReal = pontosReais?.length > 1;
  const percurso = temPercursoReal ? pontosReais : actividadeReal ? null : percursoExemplo;

  // Uma actividade real já vem com tudo calculado; uma de exemplo não tem
  // esses campos, por isso calculam-se a partir do percurso de amostra.
  const velocidadeMediaKmH =
    actividade.velocidadeMediaKmH ?? calcularVelocidadeMediaKmH(actividade.distanciaKm, actividade.duracaoMin);
  const velocidadeMaximaKmH = actividade.velocidadeMaximaKmH ?? calcularVelocidadeMaximaKmH(percurso ?? []);
  const elevacaoGanhoM = actividade.elevacaoGanhoM ?? calcularElevacaoGanho(percurso ?? []);
  const calorias =
    actividade.calorias ??
    estimarCalorias({ tipo: actividade.tipo, duracaoMin: actividade.duracaoMin, pesoKg: utilizador?.pesoKg });
  const splits = actividade.splits?.length ? actividade.splits : calcularSplits(percurso ?? []);

  const partilhar = async () => {
    try {
      const texto = `${actividade.titulo}: ${formatarDistancia(actividade.distanciaKm)} km na Deeko. Junta-te ao movimento!`;
      // Fase 14: com a actividade publicada para todos, o link mostra a pré-visualização (Open Graph) e abre a app. O id da
      // publicação de uma actividade é o da própria actividade.
      const ligacao = actividadeReal ? await ligacaoDePartilha({ publicacaoId: actividadeReal.id, uid: utilizador?.id }) : null;
      await Share.share({ message: ligacao ? `${texto}\n${ligacao}` : texto });
    } catch (erro) {
      // Partilha cancelada/indisponível - nada a fazer.
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: cores.background }}>
      <Cabecalho
        title="Detalhe da actividade"
        onBack={() => navigation.goBack()}
        right={
          podeEliminar ? (
            <Pressable
              onPress={confirmarEliminar}
              disabled={aEliminar}
              hitSlop={10}
              accessibilityRole="button"
              accessibilityLabel="Eliminar actividade">
              <Icone name="trash-2" size={20} color={cores.error} />
            </Pressable>
          ) : null
        }
      />
      <ResumoActividade
        tipo={actividade.tipo}
        data={actividade.data}
        titulo={actividade.titulo}
        subtitulo={formatarDataHora(actividade.data)}
        pontosGanhos={actividade.pontosGanhos}
        patrocinada={actividade.patrocinada === true}
        pontosEstimados={podeEliminar && actividade.pontosConfirmados === false && !actividade.eliminada}
        estadoSync={actividade.sincronizada === false ? actividade.estadoSync ?? 'PENDENTE' : null}
        distanciaKm={actividade.distanciaKm}
        // Actividades antigas só guardaram os minutos; as novas guardam os segundos.
        segundos={actividade.duracaoSeg ?? actividade.duracaoMin * 60}
        velocidadeMediaKmH={velocidadeMediaKmH}
        velocidadeMaximaKmH={velocidadeMaximaKmH}
        calorias={calorias}
        elevacaoGanhoM={elevacaoGanhoM}
        frequenciaCardiacaMedia={actividade.frequenciaCardiacaMedia}
        splits={splits}
        mostrarSplits={preferencias.segmentacao}
        percurso={percurso}
        valida={actividade.valida ?? true}
        motivosFraude={actividade.motivosFraude ?? []}
        acaoTitulo="Partilhar"
        acaoVariante="secondary"
        onAcao={partilhar}
      />
    </View>
  );
}
