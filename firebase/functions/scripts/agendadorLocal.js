#!/usr/bin/env node
'use strict';

/**
 * AGENDADOR LOCAL das funções agendadas (`onSchedule`) para o Emulator Suite.
 *
 * PORQUÊ: o emulador de Functions só regista funções agendadas se o emulador de Pub/Sub estiver a correr e,
 * mesmo assim, NUNCA as dispara sozinho (quem as dispara na nuvem é o Cloud Scheduler, que exige o plano Blaze).
 * Sem isto, ficam por correr (entre outras): expirar pagamentos e resgates, expirar subscrições, actualizar
 * rankings, lembretes de eventos, avisos de expiração, limpeza de tokens e do índice de pesquisa.
 *
 * COMO: lê as agendas do próprio `index.js` (cada função exportada traz os metadados em `__endpoint`, por isso
 * NÃO há uma lista duplicada para manter) e, à hora certa, publica uma mensagem no tópico Pub/Sub do emulador
 * (`firebase-schedule-<função>`), que é o que o emulador de Functions escuta. A função corre exactamente
 * o mesmo código que na nuvem.
 *
 * Uso (normalmente arranca sozinho com `npm run emuladores`):
 *   node functions/scripts/agendadorLocal.js                    # corre tudo à hora (intervalos e horas do dia)
 *   node functions/scripts/agendadorLocal.js --lista            # mostra as funções agendadas e a agenda
 *   node functions/scripts/agendadorLocal.js --agora=pagamentosExpirar,convitesVarrer   # dispara já e sai
 *   node functions/scripts/agendadorLocal.js --agora=todas      # dispara todas já e sai
 *   node functions/scripts/agendadorLocal.js --projecto=deeko-dev --pubsub=127.0.0.1:8085
 *
 * Sem dependências: só Node 22 (fetch global).
 */

const PREFIXO_TOPICO = 'firebase-schedule-';
const MS_MINUTO = 60 * 1000;

/**
 * Interpreta a agenda no formato do App Engine / Cloud Scheduler usado nas funções:
 *   "every 10 minutes" · "every 6 hours" · "every day 03:30"
 * Devolve { tipo: 'intervalo', ms } | { tipo: 'diario', hora, minuto } | null (formato não suportado).
 */
function interpretarAgenda(texto) {
  const t = String(texto ?? '').trim().toLowerCase();

  let m = t.match(/^every\s+(\d+)\s*(?:minutes?|mins?)$/);
  if (m && Number(m[1]) > 0) return { tipo: 'intervalo', ms: Number(m[1]) * MS_MINUTO };

  m = t.match(/^every\s+(\d+)\s*(?:hours?|hrs?)$/);
  if (m && Number(m[1]) > 0) return { tipo: 'intervalo', ms: Number(m[1]) * 60 * MS_MINUTO };

  m = t.match(/^every\s+day\s+(\d{1,2}):(\d{2})$/);
  if (m) {
    const hora = Number(m[1]);
    const minuto = Number(m[2]);
    if (hora <= 23 && minuto <= 59) return { tipo: 'diario', hora, minuto };
  }
  return null;
}

/** Hora e minuto (e dia) de `data` no fuso `fuso` (ex.: Africa/Luanda). */
function horaNoFuso(data, fuso) {
  const partes = new Intl.DateTimeFormat('en-GB', {
    timeZone: fuso || 'UTC',
    year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(data);
  const v = tipo => partes.find(p => p.type === tipo)?.value;
  return { dia: `${v('year')}-${v('month')}-${v('day')}`, hora: Number(v('hour')), minuto: Number(v('minute')) };
}

/** Funções agendadas de um módulo de Functions já carregado: [{ nome, regiao, agenda, fuso, texto }]. */
function obterAgendadas(modulo) {
  const lista = [];
  for (const [nome, fn] of Object.entries(modulo ?? {})) {
    const ep = fn && fn.__endpoint;
    if (!ep || !ep.scheduleTrigger) continue;
    const texto = ep.scheduleTrigger.schedule;
    lista.push({
      nome,
      regiao: Array.isArray(ep.region) ? ep.region[0] : ep.region ?? null,
      texto,
      fuso: ep.scheduleTrigger.timeZone ?? 'UTC',
      agenda: interpretarAgenda(texto),
    });
  }
  return lista.sort((a, b) => a.nome.localeCompare(b.nome));
}

/**
 * Cria o agendador. Tudo o que toca no mundo exterior é injectado (testável sem rede nem relógio real):
 *   publicar(funcao)  -> Promise  (publica no tópico Pub/Sub do emulador)
 *   agora()           -> Date
 *   log               -> { info, warn }
 */
function criarAgendador({ agendadas, publicar, agora = () => new Date(), log = console }) {
  const arranque = agora().getTime();
  const estado = new Map(); // nome -> { ultimoMs, ultimaChave }
  for (const f of agendadas) estado.set(f.nome, { ultimoMs: arranque, ultimaChave: null });

  const dispararUma = async (f, motivo) => {
    log.info(`[agendador] ▶ ${f.nome} (${motivo})`);
    try {
      await publicar(f);
    } catch (erro) {
      log.warn(`[agendador] ✖ ${f.nome}: ${erro.message}`);
    }
  };

  /** Chamado a cada ~30 s. Dispara o que estiver "devido". Devolve os nomes disparados. */
  async function tick() {
    const agoraDt = agora();
    const ms = agoraDt.getTime();
    const disparadas = [];
    for (const f of agendadas) {
      if (!f.agenda) continue;
      const e = estado.get(f.nome);
      if (f.agenda.tipo === 'intervalo') {
        if (ms - e.ultimoMs >= f.agenda.ms) {
          e.ultimoMs = ms;
          disparadas.push(f);
        }
      } else {
        const { dia, hora, minuto } = horaNoFuso(agoraDt, f.fuso);
        const chave = `${dia} ${hora}:${minuto}`;
        if (hora === f.agenda.hora && minuto === f.agenda.minuto && e.ultimaChave !== chave) {
          e.ultimaChave = chave;
          disparadas.push(f);
        }
      }
    }
    await Promise.all(disparadas.map(f => dispararUma(f, f.texto)));
    return disparadas.map(f => f.nome);
  }

  async function dispararAgora(nomes) {
    const escolhidas = nomes === 'todas' ? agendadas : agendadas.filter(f => nomes.includes(f.nome));
    const desconhecidas = nomes === 'todas' ? [] : nomes.filter(n => !agendadas.some(f => f.nome === n));
    if (desconhecidas.length) log.warn(`[agendador] não existe função agendada com o nome: ${desconhecidas.join(', ')}`);
    await Promise.all(escolhidas.map(f => dispararUma(f, 'manual')));
    return escolhidas.map(f => f.nome);
  }

  return { tick, dispararAgora };
}

// ---------------------------------------------------------------------------------------------- Pub/Sub (emulador)

function criarPublicadorPubSub({ projecto, host, fetchImpl = fetch, log = console }) {
  const base = `http://${host}/v1/projects/${projecto}`;
  let topicos = null;

  const carregarTopicos = async () => {
    const r = await fetchImpl(`${base}/topics`);
    if (!r.ok) throw new Error(`o Pub/Sub respondeu ${r.status}`);
    const corpo = await r.json();
    topicos = (corpo.topics ?? []).map(t => t.name.split('/').pop());
  };

  const encontrarTopico = f => {
    // O emulador usa `firebase-schedule-<nome>`; na nuvem seria `...-<nome>-<região>`. Aceita as duas.
    const candidatos = [`${PREFIXO_TOPICO}${f.nome}`, `${PREFIXO_TOPICO}${f.nome}-${f.regiao}`];
    return (topicos ?? []).find(t => candidatos.includes(t)) ?? null;
  };

  return async function publicar(f) {
    let topico = encontrarTopico(f);
    if (!topico) {
      await carregarTopicos(); // as funções registam-se depois do arranque: volta a perguntar
      topico = encontrarTopico(f);
    }
    if (!topico) {
      throw new Error('o emulador de Functions ainda não registou esta função (a arrancar?). Tenta daqui a pouco.');
    }
    const r = await fetchImpl(`${base}/topics/${topico}:publish`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ messages: [{ data: Buffer.from('{}').toString('base64') }] }),
    });
    if (!r.ok) throw new Error(`falhou a publicar em ${topico} (${r.status})`);
    log.info?.(`[agendador]   publicado em ${topico}`);
  };
}

async function esperarPubSub({ host, fetchImpl = fetch, tentativas = 120, esperaMs = 2000, dormir = ms => new Promise(r => setTimeout(r, ms)) }) {
  for (let i = 0; i < tentativas; i += 1) {
    try {
      const r = await fetchImpl(`http://${host}/v1/projects/_/topics`).catch(() => null);
      if (r) return true; // qualquer resposta HTTP = está de pé
    } catch {
      /* ainda a arrancar */
    }
    await dormir(esperaMs);
  }
  return false;
}

// ---------------------------------------------------------------------------------------------------------- CLI

function lerArgumentos(argv) {
  const a = { lista: false, agora: null, projecto: null, pubsub: null };
  for (const arg of argv) {
    if (arg === '--lista') a.lista = true;
    else if (arg.startsWith('--agora=')) a.agora = arg.slice(8) === 'todas' ? 'todas' : arg.slice(8).split(',').filter(Boolean);
    else if (arg.startsWith('--projecto=')) a.projecto = arg.slice(11);
    else if (arg.startsWith('--pubsub=')) a.pubsub = arg.slice(9);
  }
  return a;
}

async function principal(argv = process.argv.slice(2)) {
  const args = lerArgumentos(argv);
  const projecto = args.projecto || process.env.GCLOUD_PROJECT || process.env.GOOGLE_CLOUD_PROJECT || 'deeko-dev';
  const host = args.pubsub || process.env.PUBSUB_EMULATOR_HOST || '127.0.0.1:8085';

  // Só lê os metadados das funções (não executa nenhuma): não precisa dos emuladores para listar.
  process.env.GCLOUD_PROJECT = projecto;
  // eslint-disable-next-line global-require
  const agendadas = obterAgendadas(require('../index.js'));

  if (args.lista) {
    console.log(`${agendadas.length} funções agendadas:\n`);
    for (const f of agendadas) {
      console.log(`  ${f.nome.padEnd(34)} ${String(f.texto).padEnd(18)} ${f.fuso}${f.agenda ? '' : '   (formato não suportado pelo agendador local)'}`);
    }
    return 0;
  }

  console.log(`[agendador] projecto ${projecto} · Pub/Sub ${host} · ${agendadas.length} funções agendadas`);
  console.log('[agendador] à espera do emulador de Pub/Sub (arranca com: npm run emuladores)...');
  if (!(await esperarPubSub({ host }))) {
    console.error(`[agendador] o Pub/Sub não respondeu em ${host}. Confirma que o emulador está a correr (firebase.json → emulators.pubsub).`);
    return 1;
  }

  const agendador = criarAgendador({ agendadas, publicar: criarPublicadorPubSub({ projecto, host }) });

  if (args.agora) {
    // Dá tempo ao emulador de Functions para registar as funções (acontece logo depois do Pub/Sub).
    await new Promise(r => setTimeout(r, 1500));
    await agendador.dispararAgora(args.agora);
    return 0;
  }

  const semSuporte = agendadas.filter(f => !f.agenda);
  if (semSuporte.length) console.warn(`[agendador] sem suporte (ignoradas): ${semSuporte.map(f => `${f.nome} "${f.texto}"`).join(', ')}`);
  console.log('[agendador] a correr. As tarefas disparam à hora (Africa/Luanda) ou ao fim de cada intervalo. Ctrl+C para parar.');
  setInterval(() => agendador.tick().catch(e => console.warn('[agendador]', e.message)), 30 * 1000);
  return null; // fica vivo
}

if (require.main === module) {
  principal().then(codigo => {
    if (codigo !== null) process.exit(codigo);
  }).catch(erro => {
    console.error('[agendador]', erro);
    process.exit(1);
  });
}

module.exports = {
  interpretarAgenda, horaNoFuso, obterAgendadas, criarAgendador, criarPublicadorPubSub, esperarPubSub, lerArgumentos, PREFIXO_TOPICO,
};
