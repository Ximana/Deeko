/**
 * Helpers de validação de formulários, partilhados pelos ecrãs de
 * autenticação e perfil. Mantidos simples de propósito - o objectivo
 * é dar feedback imediato ao utilizador (campo vazio, email mal
 * formatado, senha curta) antes de sequer chamar a API, e não
 * substituir a validação feita no servidor.
 */

const REGEX_EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function emailValido(email) {
  return REGEX_EMAIL.test(String(email ?? '').trim());
}

/**
 * Valida os campos de login (email + senha).
 * Devolve um objecto { email?, senha? } só com as chaves que têm erro.
 */
export function validarLogin({ email, senha }) {
  const erros = {};
  if (!String(email ?? '').trim()) {
    erros.email = 'Introduz o teu email.';
  } else if (!emailValido(email)) {
    erros.email = 'Email inválido.';
  }
  if (!String(senha ?? '')) {
    erros.senha = 'Introduz a tua senha.';
  }
  return erros;
}

/**
 * Valida os campos de registo (nome + email + senha, mínimo 8 caracteres).
 */
export function validarRegisto({ nome, email, senha }) {
  const erros = {};
  if (!String(nome ?? '').trim()) {
    erros.nome = 'Introduz o teu nome.';
  }
  if (!String(email ?? '').trim()) {
    erros.email = 'Introduz o teu email.';
  } else if (!emailValido(email)) {
    erros.email = 'Email inválido.';
  }
  if (!String(senha ?? '')) {
    erros.senha = 'Introduz uma senha.';
  } else if (senha.length < 8) {
    erros.senha = 'A senha precisa de pelo menos 8 caracteres.';
  }
  return erros;
}

/** Valida apenas um email (ecrã de recuperação de senha). */
export function validarEmailRecuperacao({ email }) {
  const erros = {};
  if (!String(email ?? '').trim()) {
    erros.email = 'Introduz o teu email.';
  } else if (!emailValido(email)) {
    erros.email = 'Email inválido.';
  }
  return erros;
}

/** Valida o nome (ecrã de editar perfil). */
export function validarNome({ nome }) {
  const erros = {};
  if (!String(nome ?? '').trim()) {
    erros.nome = 'O nome não pode ficar vazio.';
  } else if (String(nome).trim().length < 3) {
    erros.nome = 'Escreve o teu nome completo.'; // mesmo mínimo do registo (e das regras do Firestore)
  }
  return erros;
}

const REGEX_DATA = /^\d{4}-\d{2}-\d{2}$/;
const REGEX_HORA = /^([01]\d|2[0-3]):[0-5]\d$/;

/**
 * Valida o formulário de criação de evento (ecrã EcraCriarEvento). A data
 * e a hora são dois campos de texto simples (sem nenhum selector nativo
 * instalado no projecto - ver package.json) em vez de um único campo de
 * data/hora, por isso são validados e combinados aqui.
 */
export function validarCriarEvento({ titulo, dataTexto, horaTexto, local, capacidade, precoTexto = '' }) {
  const erros = {};
  if (!String(titulo ?? '').trim()) {
    erros.titulo = 'Dá um nome ao evento.';
  }
  if (!REGEX_DATA.test(String(dataTexto ?? '').trim())) {
    erros.dataTexto = 'Usa o formato AAAA-MM-DD, ex.: 2026-11-11.';
  } else if (Number.isNaN(new Date(`${dataTexto}T00:00:00`).getTime())) {
    erros.dataTexto = 'Essa data não é válida.';
  }
  if (!REGEX_HORA.test(String(horaTexto ?? '').trim())) {
    erros.horaTexto = 'Usa o formato HH:MM, ex.: 07:00.';
  }
  if (!String(local ?? '').trim()) {
    erros.local = 'Indica onde é o evento.';
  }
  const capacidadeNum = Number(capacidade);
  if (!capacidade || !Number.isInteger(capacidadeNum) || capacidadeNum < 1) {
    erros.capacidade = 'Indica quantas pessoas podem inscrever-se (mínimo 1).';
  }
  // Preço opcional: vazio = inscrição gratuita.
  const precoLimpo = String(precoTexto ?? '').trim();
  if (precoLimpo && !/^\d{1,7}$/.test(precoLimpo)) {
    erros.precoTexto = 'Indica o preço só com números, em Kz (ou deixa vazio se for grátis).';
  }
  return erros;
}

/** Criar Matanga: só o nome é obrigatório (3 a 40 caracteres). */
export function validarCriarMatanga({ nome }) {
  const erros = {};
  const limpo = String(nome ?? '').trim();
  if (!limpo) erros.nome = 'Dá um nome à Matanga.';
  else if (limpo.length < 3) erros.nome = 'O nome precisa de pelo menos 3 letras.';
  else if (limpo.length > 40) erros.nome = 'O nome pode ter no máximo 40 caracteres.';
  return erros;
}

// ---------------------------------------------------------------------
// Validações do onboarding (um campo por passo) - devolvem a mensagem de
// erro, ou `null` se o valor for válido.
// ---------------------------------------------------------------------

export function validarNomePasso(nome) {
  const v = String(nome ?? '').trim();
  if (!v) return 'Introduz o teu nome.';
  if (v.length < 3) return 'Escreve o teu nome completo.';
  return null;
}

/**
 * NIF: aceita 9 a 14 caracteres alfanuméricos - cobre o NIF angolano
 * (10 dígitos, ou o formato do BI: 9 dígitos + 2 letras + 3 dígitos) e
 * os NIF de outros países (ex.: Portugal, 9 dígitos).
 */
export function validarNif(nif) {
  const v = String(nif ?? '').replace(/\s/g, '');
  if (!v) return 'Introduz o teu NIF.';
  if (!/^[A-Za-z0-9]{9,14}$/.test(v)) return 'O NIF deve ter entre 9 e 14 caracteres (só letras e números).';
  return null;
}

export function validarEmailPasso(email) {
  if (!String(email ?? '').trim()) return 'Introduz o teu email.';
  if (!emailValido(email)) return 'Email inválido.';
  return null;
}

/** Contacto: só dígitos; em Angola (+244) exige 9 dígitos a começar por 9. */
export function validarContacto(numero, ddi = '+244') {
  const v = String(numero ?? '').replace(/\s/g, '');
  if (!v) return 'Introduz o teu contacto.';
  if (!/^\d+$/.test(v)) return 'Usa apenas números.';
  if (ddi === '+244') {
    if (!/^9\d{8}$/.test(v)) return 'Número angolano inválido (9 dígitos, a começar por 9).';
  } else if (v.length < 6 || v.length > 14) {
    return 'Número inválido.';
  }
  return null;
}

export function validarIndicativo(ddi) {
  return /^\+\d{1,4}$/.test(String(ddi ?? '').trim()) ? null : 'Indicativo inválido (ex.: +244).';
}

export function validarCidade(cidade) {
  return String(cidade ?? '').trim().length >= 2 ? null : 'Indica a tua cidade.';
}

export function validarCodigoVerificacao(codigo) {
  return /^\d{6}$/.test(String(codigo ?? '')) ? null : 'O código tem 6 dígitos.';
}

export function validarPalavraPasse(senha) {
  if (!String(senha ?? '')) return 'Introduz uma palavra passe.';
  if (senha.length < 8) return 'A palavra passe precisa de pelo menos 8 caracteres.';
  return null;
}

export function validarRepetirPalavraPasse(senha, repetida) {
  if (!String(repetida ?? '')) return 'Repete a palavra passe.';
  if (senha !== repetida) return 'As palavras passe não coincidem.';
  return null;
}

export const PESO_MIN_KG = 20; // iguais às de firestore.rules
export const PESO_MAX_KG = 400;

/**
 * Converte o texto do campo "Peso" em número (aceita vírgula decimal: "68,5").
 * Vazio -> `null` (o peso é opcional: sem ele as calorias usam um valor por omissão).
 * Texto inválido -> `NaN`. Guarda no máximo 1 casa decimal.
 */
export function interpretarPeso(texto) {
  const limpo = String(texto ?? '').trim().replace(',', '.');
  if (limpo === '') return null;
  if (!/^\d+(\.\d+)?$/.test(limpo)) return NaN;
  return Math.round(parseFloat(limpo) * 10) / 10;
}

/** Erro do campo "Peso" ou `null` se estiver bem (ou vazio). */
export function validarPeso(texto) {
  const peso = interpretarPeso(texto);
  if (peso === null) return null;
  if (Number.isNaN(peso)) return 'Escreve só números (ex.: 68,5).';
  if (peso < PESO_MIN_KG || peso > PESO_MAX_KG) return `O peso deve estar entre ${PESO_MIN_KG} e ${PESO_MAX_KG} kg.`;
  return null;
}

/**
 * Valida o formulário "Alterar palavra passe". Devolve `{ senhaActual?, novaSenha?, repetir? }`
 * só com as chaves que têm erro.
 */
export function validarAlterarSenha({ senhaActual, novaSenha, repetir }) {
  const erros = {};
  if (!String(senhaActual ?? '')) erros.senhaActual = 'Introduz a palavra passe actual.';
  const erroNova = validarPalavraPasse(novaSenha);
  if (erroNova) erros.novaSenha = erroNova;
  else if (novaSenha === senhaActual) erros.novaSenha = 'A nova palavra passe tem de ser diferente da actual.';
  const erroRepetir = validarRepetirPalavraPasse(novaSenha, repetir);
  if (!erros.novaSenha && erroRepetir) erros.repetir = erroRepetir;
  return erros;
}

export default {
  emailValido,
  validarLogin,
  validarRegisto,
  validarEmailRecuperacao,
  validarNome,
  validarCriarEvento,
  validarCriarMatanga,
  validarNomePasso,
  validarNif,
  validarEmailPasso,
  validarContacto,
  validarIndicativo,
  validarCidade,
  validarCodigoVerificacao,
  validarPalavraPasse,
  validarRepetirPalavraPasse,
  interpretarPeso,
  validarPeso,
  validarAlterarSenha,
};
