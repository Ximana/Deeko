#!/usr/bin/env node
/**
 * Gera, a partir de packages/marca/marca.json, os ficheiros que cada parte do monorepo precisa
 * (a app, o back-office e as Functions são projectos independentes e não importam este pacote em
 * tempo de execução - o Metro e o deploy do Firebase não gostam de código fora da pasta):
 *
 *   apps/mobile/src/theme/marca.gerada.js              ESM  (usado por src/theme/cores.js)
 *   apps/backoffice/src/lib/marca.gerada.js            ESM  (constantes de negócio)
 *   apps/backoffice/src/app/marca.gerada.css           CSS  (variáveis --marca*, importado em globals.css)
 *   apps/landing/src/lib/marca.gerada.js               ESM  (constantes de marca)
 *   apps/landing/src/app/marca.gerada.css              CSS  (escala completa --verde-*, --preto, importado em globals.css)
 *   firebase/functions/marca.gerada.js                 CJS  (COR_MARCA, CODIGO_PREFIXO, ...)
 *   apps/mobile/android/.../values/colors.xml          cor do ícone das notificações (substituição pontual)
 *   firebase/hosting-partilha/index.html               ponto verde da página (substituição pontual)
 *
 * Uso:  node packages/marca/gerar.js              gera/actualiza
 *       node packages/marca/gerar.js --verificar  só confirma (exit 1 se algo estiver desactualizado) - serve de passo de CI
 * As imagens (logos, ícones, ilustrações) regeneram-se com  python3 scripts/gerar-identidade.py.
 */
const fs = require('fs');
const path = require('path');

const RAIZ = path.join(__dirname, '..', '..');
const marca = JSON.parse(fs.readFileSync(path.join(__dirname, 'marca.json'), 'utf8'));
const c = marca.cores;
const HEX = /^#[0-9A-Fa-f]{6}$/;
for (const [k, v] of Object.entries(c)) {
  if (!HEX.test(v)) throw new Error(`marca.json: cor "${k}" inválida (${v}); usa #RRGGBB.`);
}
if (!/^[A-Z]{2,8}$/.test(marca.negocio.codigoPrefixo)) throw new Error('marca.json: codigoPrefixo deve ter 2-8 letras maiúsculas.');

const AVISO = '// ⚠️ FICHEIRO GERADO por packages/marca/gerar.js a partir de packages/marca/marca.json. Não editar à mão.\n';
const dados = JSON.stringify({ nome: marca.nome, cores: c, negocio: marca.negocio }, null, 2);
const minusc = h => h.toLowerCase();

const gerados = {
  'apps/mobile/src/theme/marca.gerada.js': `${AVISO}export const marca = ${dados};\n\nexport default marca;\n`,
  'apps/backoffice/src/lib/marca.gerada.js': `${AVISO}export const marca = ${dados};\n\nexport default marca;\n`,
  'apps/landing/src/lib/marca.gerada.js': `${AVISO}export const marca = ${dados};\n\nexport default marca;\n`,
  'firebase/functions/marca.gerada.js': `'use strict';\n${AVISO}const marca = ${dados};\n\nmodule.exports = {\n  marca,\n  COR_MARCA: marca.cores.verde,\n  CODIGO_PREFIXO: marca.negocio.codigoPrefixo,\n};\n`,
  'apps/backoffice/src/app/marca.gerada.css':
    `/* ⚠️ FICHEIRO GERADO por packages/marca/gerar.js a partir de packages/marca/marca.json. Não editar à mão. */\n` +
    `:root {\n` +
    `  --marca: ${minusc(c.verde)};          /* verde-lima: preenchimentos (botões, item activo) */\n` +
    `  --marca-escura: ${minusc(c.verde600)};   /* verde escuro: texto/ligações sobre fundo claro */\n` +
    `  --marca-suave: ${minusc(c.verde50)};\n` +
    `  --marca-borda: ${minusc(c.verde200)};\n` +
    `  --marca-sobre: ${minusc(c.preto)};    /* texto sobre --marca (o verde-lima é claro) */\n` +
    `}\n`,
  'apps/landing/src/app/marca.gerada.css':
    `/* ⚠️ FICHEIRO GERADO por packages/marca/gerar.js a partir de packages/marca/marca.json. Não editar à mão. */\n` +
    `:root {\n` +
    `  --marca: ${minusc(c.verde)};          /* verde-lima: preenchimentos (botões, destaques) */\n` +
    `  --marca-escura: ${minusc(c.verde600)};   /* texto/ligações sobre fundo claro */\n` +
    `  --marca-suave: ${minusc(c.verde50)};\n` +
    `  --marca-borda: ${minusc(c.verde200)};\n` +
    `  --marca-sobre: ${minusc(c.preto)};    /* texto sobre --marca e cor do texto principal */\n` +
    `  --verde-100: ${minusc(c.verde100)};\n` +
    `  --verde-300: ${minusc(c.verde300)};\n` +
    `  --verde-700: ${minusc(c.verde700)};\n` +
    `  --verde-escuro: ${minusc(c.verdeEscuro)};\n` +
    `  --preto: ${minusc(c.preto)};\n` +
    `}\n`,
};

// Substituições pontuais em ficheiros escritos à mão.
const substituicoes = {
  'apps/mobile/android/app/src/main/res/values/colors.xml': [[/(<color name="notificacao_cor">)#[0-9A-Fa-f]{6}(<\/color>)/, `$1${c.verde}$2`]],
  'firebase/hosting-partilha/index.html': [[/(\.ponto\{[^}]*background:)#[0-9a-fA-F]{6}/, `$1${minusc(c.verde)}`]],
};

const soVerificar = process.argv.includes('--verificar');
let desactualizados = 0;
const escrever = (rel, novo) => {
  const f = path.join(RAIZ, rel);
  const antes = fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : null;
  if (antes === novo) return;
  desactualizados += 1;
  if (soVerificar) console.log('Desactualizado:', rel);
  else { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, novo); console.log('Gerado:', rel); }
};
Object.entries(gerados).forEach(([rel, txt]) => escrever(rel, txt));
Object.entries(substituicoes).forEach(([rel, regras]) => {
  const f = path.join(RAIZ, rel);
  let txt = fs.readFileSync(f, 'utf8');
  regras.forEach(([re, novo]) => { txt = txt.replace(re, novo); });
  escrever(rel, txt);
});
if (!desactualizados) console.log('Tudo sincronizado com packages/marca/marca.json ✔');
process.exit(soVerificar && desactualizados ? 1 : 0);
