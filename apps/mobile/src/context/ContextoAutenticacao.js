import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { normalizarCodigoConvite } from '../utils/convites';
import { guardarConvitePendente, limparConvitePendente } from '../utils/ligacoes';
import { limparPreferenciaBeneficiosLegada, lerPreferenciaBeneficiosLegada } from '../utils/preferenciasLegadas';
import {
  actualizarPerfil,
  alterarSenha as alterarSenhaFirebase,
  aguardarAppCheck,
  completarRegisto,
  contaTemSenha,
  criarErro,
  limparRegistoLocal,
  observarDispositivoActual,
  observarRenovacaoToken,
  pedirPermissaoNotificacoes,
  preferenciasDe,
  registarDispositivo,
  registarErro,
  removerAvatar,
  removerDispositivoActual,
  substituirAvatar,
  confirmarCodigo,
  CAMPOS_EDITAVEIS,
  codigoDoErro,
  definirUtilizadorTelemetria,
  eliminarConta as eliminarContaFirebase,
  entrarComEmail,
  entrarComApple,
  entrarComGoogle,
  enviarCodigo,
  EVENTOS,
  metodoDeRegisto,
  observarPerfil,
  observarRevogacaoApple,
  observarSessao,
  provedoresDe,
  recuperarSenha as recuperarSenhaFirebase,
  registarConta,
  registarEvento,
  aplicarCodigoConvite,
  terminarSessao,
  utilizadorFirebase,
} from '../services/firebase';
import { limparDadosLocais as limparDadosLocaisActividades, limparProgressoLocalLegado } from '../services/actividades/armazenamentoLocal';

// Sessão demo (convidado): vive só neste telemóvel, não toca no Firebase.
const DEMO_KEY = '@deeko/utilizador';
// Restos da Fase 3 (pontos somados NO TELEMÓVEL): já não se usam. Decisão da Fase 4: perdem-se.
// Ainda é pré-lançamento, e as actividades já enviadas são pagas pelo servidor.
// Apagam-se uma vez, ao entrar (ver `limparProgressoLocalLegado`).

// Se o servidor não responder neste tempo ao arrancar, a app deixa de esperar
// (continua a escutar e entra assim que houver resposta).
const ESPERA_PERFIL_MS = 8000;

const utilizadorDemo = {
  id: 'demo-1',
  nome: 'Convidado',
  email: 'convidado@deeko.com',
  avatarUrl: null,
  // Só a sessão DEMO (convidado) guarda isto neste telemóvel. Numa conta real estes números
  // são do servidor. O nível não é guardado: deriva de `distanciaTotalKm` (utils/niveis.js).
  totalActividades: 0,
  diasConsistentesSeguidos: 0,
  desafiosConcluidos: 0,
  saldoPontos: 0,
  distanciaTotalKm: 0,
  pesoKg: 70,
};

const ContextoAutenticacao = createContext(null);

export function ProvedorAutenticacao({ children }) {
  const [authPronta, setAuthPronta] = useState(false);
  const [demoPronta, setDemoPronta] = useState(false);
  const [perfil, setPerfil] = useState(null); // documento utilizadores/{uid}
  const [contaPendente, setContaPendente] = useState(null); // conta Firebase sem perfil -> completar registo
  const [demo, setDemo] = useState(null);

  // Espelhos em ref, para callbacks de longa duração lerem o valor actual.
  const perfilRef = useRef(null);
  const demoRef = useRef(null);
  // Há um registo por email a decorrer (a conta de telefone já existe mas o
  // perfil ainda não): não decidir nada com base no estado da sessão.
  const registoEmCurso = useRef(false);
  // A eliminar a conta: ignora o perfil a desaparecer.
  const aEliminar = useRef(false);
  // Canal ('EMAIL' | 'SMS') e destino realmente verificados neste registo.
  const verificacao = useRef(null);
  // Último evento do perfil (para o reavaliar quando termina o registo).
  const ultimoEvento = useRef(null);
  // uid cuja situação (tem perfil / não tem) já ficou decidida.
  const decididoUid = useRef(null);
  const esperas = useRef([]);

  const guardarPerfil = useCallback(valor => {
    perfilRef.current = valor;
    setPerfil(valor);
  }, []);

  // ---- espera pela decisão sobre um utilizador (para o login só "terminar"
  // quando a app já sabe para onde ir) ----------------------------------------
  const resolverEsperas = useCallback(() => {
    const pendentes = esperas.current;
    esperas.current = [];
    pendentes.forEach(resolver => resolver());
  }, []);

  const marcarDecidido = useCallback(
    uid => {
      decididoUid.current = uid;
      setAuthPronta(true);
      resolverEsperas();
    },
    [resolverEsperas],
  );

  const aguardarDecisao = useCallback(
    (uid, limiteMs = 10000) =>
      new Promise(resolver => {
        // Já decidido, ou a sessão deste utilizador já terminou (ex.: a Apple revogou a credencial
        // mesmo a seguir ao login): não há nada por que esperar.
        if (decididoUid.current === uid || utilizadorFirebase()?.uid !== uid) {
          resolver();
          return;
        }
        const temporizador = setTimeout(resolver, limiteMs);
        esperas.current.push(() => {
          clearTimeout(temporizador);
          resolver();
        });
      }),
    [],
  );

  // ---- interpretar o estado do perfil ---------------------------------------
  const tratarEvento = useCallback(
    (user, evento) => {
      ultimoEvento.current = { user, evento };
      if (registoEmCurso.current || aEliminar.current) return;

      if (evento.existe) {
        guardarPerfil(evento.perfil);
        setContaPendente(null);
        marcarDecidido(user.uid);
        return;
      }

      // Sem rede, "não existe" vindo da cache não é fiável: espera pelo servidor.
      if (evento.daCache) return;

      guardarPerfil(null);
      const provedores = provedoresDe(user);
      if (provedores.includes('google.com') || provedores.includes('apple.com') || provedores.includes('password')) {
        // Conta válida sem perfil (Google/Apple novos, ou registo interrompido).
        setContaPendente({
          uid: user.uid,
          nome: user.displayName ?? '',
          email: user.email ?? '',
          avatarUrl: user.photoURL ?? null,
          provedores,
        });
        marcarDecidido(user.uid);
      } else {
        // Só telefone: registo abandonado. Limpa.
        setContaPendente(null);
        terminarSessao().catch(() => {});
        marcarDecidido(user.uid);
      }
    },
    [guardarPerfil, marcarDecidido],
  );

  // ---- arranque: demo guardada + sessão Firebase ----------------------------
  useEffect(() => {
    (async () => {
      try {
        const guardado = await AsyncStorage.getItem(DEMO_KEY);
        if (guardado) {
          const lido = JSON.parse(guardado);
          demoRef.current = lido;
          setDemo(lido);
        }
      } catch {
        // cópia ilegível: ignora
      } finally {
        setDemoPronta(true);
      }
    })();
  }, []);

  useEffect(() => {
    let cancelarPerfil = null;
    let temporizador = null;

    const limpar = () => {
      cancelarPerfil?.();
      cancelarPerfil = null;
      cancelarRevogacao?.();
      cancelarRevogacao = null;
      clearTimeout(temporizador);
    };

    const deixarDeEsperar = uid => {
      // Servidor não respondeu: segue sem perfil; a escuta continua activa.
      if (decididoUid.current !== uid) marcarDecidido(uid);
    };

    let desligado = false;
    let cancelarSessao = null;
    let cancelarRevogacao = null;

    const aoMudarSessao = user => {
      limpar();
      decididoUid.current = null;
      ultimoEvento.current = null;
      definirUtilizadorTelemetria(user?.uid ?? null);

      if (!user) {
        guardarPerfil(null);
        setContaPendente(null);
        marcarDecidido(null);
        return;
      }

      // Sign in with Apple: se o utilizador revogar a app nas definições do Apple ID, termina a sessão.
      cancelarRevogacao = observarRevogacaoApple(user, () => {
        terminarSessao().catch(() => {});
      });

      temporizador = setTimeout(() => deixarDeEsperar(user.uid), ESPERA_PERFIL_MS);
      cancelarPerfil = observarPerfil(
        user.uid,
        evento => tratarEvento(user, evento),
        () => deixarDeEsperar(user.uid), // erro de leitura: não bloquear a app
      );
    };

    // Com o App Check obrigatório, o 1.º pedido ao Firebase já tem de levar
    // token: espera (pouco) que esteja pronto antes de começar a escutar.
    aguardarAppCheck().then(() => {
      if (!desligado) cancelarSessao = observarSessao(aoMudarSessao);
    });

    return () => {
      desligado = true;
      cancelarSessao?.();
      limpar();
    };
  }, [guardarPerfil, marcarDecidido, tratarEvento]);

  // ---- pontos, quilómetros e contadores ------------------------------------
  // Vêm do servidor, no próprio documento do perfil (escutado em tempo real): quando a Cloud
  // Function valida uma actividade, `saldoPontos` e `distanciaTotalKm` mudam aqui sozinhos.
  // Não há sobreposição local: o telemóvel não decide quantos pontos tem.
  const uidDoPerfil = perfil?.id ?? null;
  useEffect(() => {
    if (!uidDoPerfil) return;
    limparProgressoLocalLegado(uidDoPerfil);
  }, [uidDoPerfil]);

  const utilizador = useMemo(() => (perfil ?? demo), [perfil, demo]);
  // Preferências efectivas (o que guardou por cima dos valores por omissão).
  const preferencias = useMemo(() => preferenciasDe(utilizador), [utilizador]);
  // Só contas com início de sessão por palavra passe a podem alterar.
  const temSenha = useMemo(() => !!uidDoPerfil && contaTemSenha(utilizadorFirebase()), [uidDoPerfil]);

  // ---- este dispositivo: lista de sessões + token FCM -----------------------
  // Regista o telemóvel na conta (para "Sessões activas" e, na Fase 8, as notificações) e
  // reage a duas coisas: o token FCM renovar-se e outro dispositivo terminar esta sessão.
  useEffect(() => {
    if (!uidDoPerfil) return undefined;
    let activo = true;
    let cancelarObservacao = null;
    let cancelarToken = null;

    const sairPorRevogacao = () => {
      limparRegistoLocal(uidDoPerfil);
      terminarSessao().catch(() => {});
    };

    (async () => {
      try {
        const resultado = await registarDispositivo(uidDoPerfil);
        if (!activo) return;
        if (resultado.estado === 'revogado') {
          sairPorRevogacao();
          return;
        }
        if (resultado.estado !== 'registado') return;
        cancelarObservacao = observarDispositivoActual(uidDoPerfil, resultado.instalacaoId, sairPorRevogacao);
        cancelarToken = observarRenovacaoToken(uidDoPerfil, resultado.instalacaoId);
      } catch (erro) {
        // Secundário: a app funciona sem isto.
        registarErro(erro, 'registar-dispositivo');
      }
    })();

    return () => {
      activo = false;
      cancelarObservacao?.();
      cancelarToken?.();
    };
  }, [uidDoPerfil]);

  // ---- acções ---------------------------------------------------------------
  const limparDemo = useCallback(async () => {
    demoRef.current = null;
    setDemo(null);
    await AsyncStorage.removeItem(DEMO_KEY).catch(() => {});
  }, []);

  const login = useCallback(
    async (email, senha) => {
      registoEmCurso.current = false;
      verificacao.current = null;
      await limparDemo();
      try {
        const user = await entrarComEmail(email, senha);
        await aguardarDecisao(user.uid);
        registarEvento(EVENTOS.LOGIN, { metodo: 'email' });
      } catch (erro) {
        registarEvento(EVENTOS.ERRO_AUTENTICACAO, { codigo: codigoDoErro(erro), accao: 'login' });
        throw erro;
      }
    },
    [aguardarDecisao, limparDemo],
  );

  /** Resolve `{ cancelado: true }` se o utilizador fechou o selector Google. */
  const loginGoogle = useCallback(async () => {
    registoEmCurso.current = false;
    verificacao.current = null;
    let resultado;
    try {
      resultado = await entrarComGoogle();
    } catch (erro) {
      registarEvento(EVENTOS.ERRO_AUTENTICACAO, { codigo: codigoDoErro(erro), accao: 'google' });
      throw erro;
    }
    if (resultado.cancelado) return resultado;
    await limparDemo();
    await aguardarDecisao(resultado.user.uid);
    registarEvento(EVENTOS.LOGIN, { metodo: 'google' });
    return resultado;
  }, [aguardarDecisao, limparDemo]);

  /**
   * Login/registo com a Apple (só iOS 13+). Resolve `{ cancelado: true }` se o utilizador fechou a folha.
   * A Apple só dá o nome na 1.ª vez: se a conta ficar "pendente", o nome segue já pré-preenchido.
   */
  const loginApple = useCallback(async () => {
    registoEmCurso.current = false;
    verificacao.current = null;
    let resultado;
    try {
      resultado = await entrarComApple();
    } catch (erro) {
      registarEvento(EVENTOS.ERRO_AUTENTICACAO, { codigo: codigoDoErro(erro), accao: 'apple' });
      throw erro;
    }
    if (resultado.cancelado) return resultado;
    await limparDemo();
    await aguardarDecisao(resultado.user.uid);
    // O estado "pendente" foi decidido com o utilizador ANTES de o nome ser guardado: junta-o agora.
    if (resultado.nome) {
      setContaPendente(pendente => (pendente && !pendente.nome ? { ...pendente, nome: resultado.nome } : pendente));
    }
    registarEvento(EVENTOS.LOGIN, { metodo: 'apple' });
    return resultado;
  }, [aguardarDecisao, limparDemo]);

  const entrarComoDemo = useCallback(async () => {
    registoEmCurso.current = false;
    demoRef.current = utilizadorDemo;
    setDemo(utilizadorDemo);
    await AsyncStorage.setItem(DEMO_KEY, JSON.stringify(utilizadorDemo)).catch(() => {});
  }, []);

  const recuperarSenha = useCallback(email => recuperarSenhaFirebase(email), []);

  // Verificação do contacto no registo ---------------------------------------
  const enviarCodigoVerificacao = useCallback(async ({ canal, destino, reenviar, aoVerificarAutomaticamente }) => {
    if (canal === 'SMS') {
      // A confirmação autentica um utilizador de telefone: enquanto o registo
      // não acabar, a app não deve reagir a essa sessão.
      registoEmCurso.current = true;
      // Se sobrou um utilizador de um registo anterior, limpa-o.
      if (utilizadorFirebase() && !perfilRef.current) await terminarSessao().catch(() => {});
    }
    const resultado = await enviarCodigo({ canal, destino, reenviar, aoVerificarAutomaticamente });
    registarEvento(EVENTOS.VERIFICACAO_ENVIADA, { canal });
    return resultado;
  }, []);

  const confirmarCodigoVerificacao = useCallback(async ({ canal, destino, codigo }) => {
    if (canal === 'SMS') registoEmCurso.current = true;
    try {
      await confirmarCodigo({ canal, destino, codigo });
    } catch (erro) {
      if (canal === 'SMS' && !utilizadorFirebase()) registoEmCurso.current = false;
      throw erro;
    }
    verificacao.current = { canal, destino };
    registarEvento(EVENTOS.VERIFICACAO_CONCLUIDA, { canal });
  }, []);

  /**
   * Termina o registo. `dados` vem do onboarding. Se existir uma conta Firebase
   * sem perfil (Google / registo interrompido) só cria o perfil; senão cria a
   * conta de email + perfil.
   */
  /**
   * Fase 14: aplica o código de convite escrito (ou vindo de um link) no registo. Melhor esforço e SEM esperar: um código mau ou uma falha
   * de rede nunca impede o registo. Se falhar, o código fica guardado e «Convidar amigos» oferece-o já preenchido (nos primeiros dias).
   */
  const aplicarConviteDoRegisto = useCallback(dados => {
    const codigo = normalizarCodigoConvite(dados?.codigoConvite);
    if (!codigo) {return;}
    aplicarCodigoConvite(codigo)
      .then(() => limparConvitePendente())
      .catch(() => guardarConvitePendente(codigo));
  }, []);

  const registar = useCallback(
    async dados => {
      if (contaPendente) {
        try {
          await completarRegisto({ dados });
        } catch (erro) {
          registarEvento(EVENTOS.ERRO_AUTENTICACAO, { codigo: codigoDoErro(erro), accao: 'registo' });
          throw erro;
        }
        aplicarConviteDoRegisto(dados);
        await aguardarDecisao(contaPendente.uid);
        registarEvento(EVENTOS.REGISTO_CONCLUIDO, {
          metodo: metodoDeRegisto({ providerData: (contaPendente.provedores ?? []).map(providerId => ({ providerId })) }),
        });
        return;
      }

      registoEmCurso.current = true;
      const canalVerificado = verificacao.current?.canal ?? null;
      let user;
      try {
        user = await registarConta({ dados, canalVerificado });
      } catch (erro) {
        registarEvento(EVENTOS.ERRO_AUTENTICACAO, { codigo: codigoDoErro(erro), accao: 'registo' });
        throw erro;
      }
      registoEmCurso.current = false;
      verificacao.current = null;
      await limparDemo();
      aplicarConviteDoRegisto(dados);

      // Aplica agora o perfil acabado de criar (o evento chegou enquanto o
      // registo estava "em curso" e foi guardado).
      const ultimo = ultimoEvento.current;
      if (ultimo && ultimo.user.uid === user.uid) tratarEvento(ultimo.user, ultimo.evento);
      await aguardarDecisao(user.uid);
      registarEvento(EVENTOS.REGISTO_CONCLUIDO, { metodo: 'email', canal_verificacao: canalVerificado ?? 'nenhum' });
    },
    [aguardarDecisao, aplicarConviteDoRegisto, contaPendente, limparDemo, tratarEvento],
  );

  /** Abandona um registo a meio (volta atrás no primeiro passo, "usar outra conta"). */
  const cancelarRegisto = useCallback(async () => {
    registoEmCurso.current = false;
    verificacao.current = null;
    // Só termina a sessão se for um registo incompleto - nunca a de quem já tem perfil.
    if (utilizadorFirebase() && !perfilRef.current) await terminarSessao().catch(() => {});
  }, []);

  const logout = useCallback(async () => {
    registarEvento(EVENTOS.LOGOUT); // antes de terminar: ainda há utilizador associado
    registoEmCurso.current = false;
    verificacao.current = null;
    // Enquanto ainda há sessão: este telemóvel deixa de constar (e de receber notificações) desta conta.
    const uid = perfilRef.current?.id;
    if (uid) await removerDispositivoActual(uid).catch(() => {});
    await limparDemo();
    await terminarSessao().catch(() => {});
  }, [limparDemo]);

  /**
   * Actualiza o utilizador. Conta real: só os campos editáveis (nome, avatar, peso...) e vão
   * para o Firestore; pontos, quilómetros e contadores são do servidor e esta chamada REJEITA-os
   * (`app/campo-nao-editavel`). Sessão demo: tudo fica só neste telemóvel.
   */
  const actualizarUtilizador = useCallback(async alteracoes => {
    if (!perfilRef.current) {
      // Sessão demo.
      const novo = { ...(demoRef.current ?? utilizadorDemo), ...alteracoes };
      demoRef.current = novo;
      setDemo(novo);
      await AsyncStorage.setItem(DEMO_KEY, JSON.stringify(novo)).catch(() => {});
      return;
    }

    const uid = perfilRef.current.id;
    const anterior = perfilRef.current;
    const proibidos = Object.keys(alteracoes).filter(campo => !CAMPOS_EDITAVEIS.includes(campo));
    if (proibidos.length > 0) throw criarErro('app/campo-nao-editavel', `Campo não editável: ${proibidos.join(', ')}`);
    if (Object.keys(alteracoes).length === 0) return;
    guardarPerfil({ ...anterior, ...alteracoes }); // optimista
    try {
      await actualizarPerfil(uid, alteracoes);
    } catch (erro) {
      guardarPerfil(anterior);
      throw erro;
    }
  }, [guardarPerfil]);

  /** Troca a foto de perfil: envia para o Storage e grava o URL no perfil (privado e público). */
  const alterarFoto = useCallback(
    async uriLocal => {
      const uid = perfilRef.current?.id;
      if (!uid) throw criarErro('app/sem-sessao');
      const url = await substituirAvatar({ uid, uriLocal, gravar: avatarUrl => actualizarUtilizador({ avatarUrl }) });
      registarEvento(EVENTOS.PERFIL_ACTUALIZADO, { campos: 1, foto: true });
      return url;
    },
    [actualizarUtilizador],
  );

  const removerFoto = useCallback(async () => {
    const uid = perfilRef.current?.id;
    if (!uid) throw criarErro('app/sem-sessao');
    await removerAvatar({ uid, gravar: avatarUrl => actualizarUtilizador({ avatarUrl }) });
    registarEvento(EVENTOS.PERFIL_ACTUALIZADO, { campos: 1, foto: true });
  }, [actualizarUtilizador]);

  /** Guarda UMA preferência (ver PREFERENCIAS_OMISSAO em services/firebase/perfil.js). */
  const definirPreferencia = useCallback(
    (chave, valor) => {
      const actuais = preferenciasDe(perfilRef.current ?? demoRef.current);
      return actualizarUtilizador({ preferencias: { ...actuais, [chave]: !!valor } });
    },
    [actualizarUtilizador],
  );

  /**
   * Liga/desliga as notificações push. Ligar pede a permissão ao sistema; se for recusada, a preferência
   * NÃO é ligada e devolve false (a UI explica como a dar nas definições do telemóvel).
   */
  const definirNotificacoesPush = useCallback(
    async valor => {
      if (valor && !(await pedirPermissaoNotificacoes())) return false;
      await definirPreferencia('notificacoesPush', valor);
      // Actualiza `pushActivo` no documento deste dispositivo.
      if (valor && perfilRef.current) registarDispositivo(perfilRef.current.id).catch(() => {});
      return true;
    },
    [definirPreferencia],
  );

  /** Altera a palavra passe (pede a actual). Só contas com palavra passe. */
  const alterarSenha = useCallback(async ({ senhaActual, novaSenha }) => {
    await alterarSenhaFirebase({ senhaActual, novaSenha });
    registarEvento(EVENTOS.SENHA_ALTERADA);
  }, []);

  // Migra a antiga preferência "notificar benefícios" (AsyncStorage, só neste telemóvel) para o perfil.
  useEffect(() => {
    if (!uidDoPerfil) return;
    let activo = true;
    (async () => {
      const legado = await lerPreferenciaBeneficiosLegada();
      if (legado === null || !activo) return;
      const actual = perfilRef.current;
      if (!actual || actual.id !== uidDoPerfil) return;
      if (preferenciasDe(actual).notificarBeneficios !== legado) await definirPreferencia('notificarBeneficios', legado);
      await limparPreferenciaBeneficiosLegada(); // só depois de guardar: se falhar, tenta-se na próxima vez
    })().catch(() => {});
    return () => {
      activo = false;
    };
  }, [uidDoPerfil, definirPreferencia]);

  // Fase 9: as Matangas e eventos criados antes (guardados só neste telemóvel) passam para o servidor, uma vez.
  useEffect(() => {
    if (!uidDoPerfil) return undefined;
    let activo = true;
    (async () => {
      const servicos = require('../services/firebase/comunidade'); // eslint-disable-line global-require
      const { migrarComunidadeLocal } = require('../utils/migracaoComunidade'); // eslint-disable-line global-require
      if (activo) await migrarComunidadeLocal(uidDoPerfil, servicos);
    })().catch(() => {}); // sem rede etc.: repete na próxima abertura
    return () => {
      activo = false;
    };
  }, [uidDoPerfil]);

  /**
   * Elimina a conta definitivamente. Contas com palavra passe precisam de
   * `senha`; contas Google voltam a pedir a conta Google. Resolve false se o
   * utilizador cancelou.
   */
  const eliminarConta = useCallback(
    async ({ senha } = {}) => {
      if (!perfilRef.current) {
        await logout(); // demo
        return true;
      }
      const uid = perfilRef.current.id;
      aEliminar.current = true;
      try {
        const feito = await eliminarContaFirebase({ senha, nif: perfilRef.current.nif });
        if (feito) {
          registarEvento(EVENTOS.CONTA_ELIMINADA);
          await limparRegistoLocal(uid);
          await limparDadosLocaisActividades(uid); // histórico, fila e cache de actividades deste telemóvel
        }
        return feito;
      } finally {
        aEliminar.current = false;
      }
    },
    [logout],
  );

  const aVerificarSessao = !(authPronta && demoPronta);

  const valor = useMemo(
    () => ({
      aVerificarSessao,
      autenticado: !!utilizador,
      eDemo: !perfil && !!demo,
      utilizador,
      contaPendente,
      login,
      loginGoogle,
      loginApple,
      entrarComoDemo,
      recuperarSenha,
      enviarCodigoVerificacao,
      confirmarCodigoVerificacao,
      registar,
      cancelarRegisto,
      logout,
      actualizarUtilizador,
      alterarFoto,
      removerFoto,
      preferencias,
      definirPreferencia,
      definirNotificacoesPush,
      temSenha,
      alterarSenha,
      eliminarConta,
    }),
    [
      aVerificarSessao,
      perfil,
      demo,
      utilizador,
      contaPendente,
      login,
      loginGoogle,
      loginApple,
      entrarComoDemo,
      recuperarSenha,
      enviarCodigoVerificacao,
      confirmarCodigoVerificacao,
      registar,
      cancelarRegisto,
      logout,
      actualizarUtilizador,
      alterarFoto,
      removerFoto,
      preferencias,
      definirPreferencia,
      definirNotificacoesPush,
      temSenha,
      alterarSenha,
      eliminarConta,
    ],
  );

  return <ContextoAutenticacao.Provider value={valor}>{children}</ContextoAutenticacao.Provider>;
}

export function useAutenticacao() {
  const contexto = useContext(ContextoAutenticacao);
  if (!contexto) throw new Error('useAutenticacao tem de ser usado dentro de ProvedorAutenticacao');
  return contexto;
}
