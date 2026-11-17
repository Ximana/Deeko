/* eslint-disable no-bitwise */
/**
 * Gerador de QR Code (modo byte, versões 1 a 10, correcção de erros L/M/Q/H), sem dependências.
 * Serve para mostrar o código de um resgate: o parceiro lê-o no Balcão do back-office.
 *
 * `gerarQr('DEEKO-ABCDE-23456')` -> { tamanho, modulos: boolean[][] }  (true = módulo escuro)
 * `caminhoQr(qr)` -> string de path SVG (um só <Path>), em unidades de módulo, sem margem.
 * Algoritmo da norma ISO/IEC 18004 (Reed-Solomon sobre GF(256), 8 máscaras, penalizações). Testado
 * a descodificar com um leitor real (ver docs/12. VALIDACAO_FASE10.md).
 */
const ECC = { L: 0, M: 1, Q: 2, H: 3 };
const FORMATO_BITS = { L: 1, M: 0, Q: 3, H: 2 };
// codewords de correcção por bloco e nº de blocos, índice [ecc][versão]
const ECC_POR_BLOCO = [
  [-1, 7, 10, 15, 20, 26, 18, 20, 24, 30, 18],
  [-1, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26],
  [-1, 13, 22, 18, 26, 18, 24, 18, 22, 20, 24],
  [-1, 17, 28, 22, 16, 22, 28, 26, 26, 24, 28],
];
const N_BLOCOS = [
  [-1, 1, 1, 1, 1, 1, 2, 2, 2, 2, 4],
  [-1, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5],
  [-1, 1, 1, 2, 2, 4, 4, 6, 6, 8, 8],
  [-1, 1, 1, 2, 4, 4, 4, 5, 6, 8, 8],
];
const VERSAO_MAX = 10;

const bit = (x, i) => ((x >>> i) & 1) !== 0;

function modulosDeDados(v) {
  let r = (16 * v + 128) * v + 64;
  if (v >= 2) {
    const n = Math.floor(v / 7) + 2;
    r -= (25 * n - 10) * n - 55;
    if (v >= 7) {r -= 36;}
  }
  return r;
}
const codewordsDeDados = (v, e) => Math.floor(modulosDeDados(v) / 8) - ECC_POR_BLOCO[e][v] * N_BLOCOS[e][v];

// ---- Reed-Solomon
function multiplicarGf(x, y) {
  let z = 0;
  for (let i = 7; i >= 0; i -= 1) {
    z = (z << 1) ^ ((z >>> 7) * 0x11d);
    z ^= ((y >>> i) & 1) * x;
  }
  return z;
}
function divisorRs(grau) {
  const r = new Array(grau).fill(0);
  r[grau - 1] = 1;
  let raiz = 1;
  for (let i = 0; i < grau; i += 1) {
    for (let j = 0; j < r.length; j += 1) {
      r[j] = multiplicarGf(r[j], raiz);
      if (j + 1 < r.length) {r[j] ^= r[j + 1];}
    }
    raiz = multiplicarGf(raiz, 0x02);
  }
  return r;
}
function restoRs(dados, divisor) {
  const r = divisor.map(() => 0);
  for (const b of dados) {
    const f = b ^ r.shift();
    r.push(0);
    divisor.forEach((c, i) => { r[i] ^= multiplicarGf(c, f); });
  }
  return r;
}

function paraUtf8(texto) {
  const out = [];
  for (const c of unescape(encodeURIComponent(texto))) {out.push(c.charCodeAt(0));}
  return out;
}

function codificar(bytes, ecc) {
  let versao = 1;
  for (; ; versao += 1) {
    if (versao > VERSAO_MAX) {throw new Error('Texto demasiado longo para o QR.');}
    const cap = codewordsDeDados(versao, ecc) * 8;
    const bitsCont = versao < 10 ? 8 : 16;
    if (4 + bitsCont + bytes.length * 8 <= cap) {break;}
  }
  const bits = [];
  const juntar = (val, n) => { for (let i = n - 1; i >= 0; i -= 1) {bits.push((val >>> i) & 1);} };
  juntar(0x4, 4);
  juntar(bytes.length, versao < 10 ? 8 : 16);
  bytes.forEach(b => juntar(b, 8));
  const cap = codewordsDeDados(versao, ecc) * 8;
  juntar(0, Math.min(4, cap - bits.length));
  juntar(0, (8 - (bits.length % 8)) % 8);
  for (let pad = 0xec; bits.length < cap; pad ^= 0xec ^ 0x11) {juntar(pad, 8);}
  const dados = [];
  for (let i = 0; i < bits.length; i += 8) {dados.push(parseInt(bits.slice(i, i + 8).join(''), 2));}

  // blocos + intercalação
  const nBlocos = N_BLOCOS[ecc][versao];
  const eccBloco = ECC_POR_BLOCO[ecc][versao];
  const total = Math.floor(modulosDeDados(versao) / 8);
  const curtos = nBlocos - (total % nBlocos);
  const tamCurto = Math.floor(total / nBlocos);
  const divisor = divisorRs(eccBloco);
  const blocos = [];
  for (let i = 0, k = 0; i < nBlocos; i += 1) {
    const d = dados.slice(k, k + tamCurto - eccBloco + (i < curtos ? 0 : 1));
    k += d.length;
    const e = restoRs(d, divisor);
    if (i < curtos) {d.push(0);}
    blocos.push(d.concat(e));
  }
  const final = [];
  for (let i = 0; i < blocos[0].length; i += 1) {
    blocos.forEach((b, j) => { if (i !== tamCurto - eccBloco || j >= curtos) {final.push(b[i]);} });
  }
  return { versao, codewords: final };
}

// ---- matriz
function criarMatriz(versao) {
  const n = versao * 4 + 17;
  const m = Array.from({ length: n }, () => new Array(n).fill(false));
  const funcao = Array.from({ length: n }, () => new Array(n).fill(false));
  const pôr = (x, y, escuro) => { m[y][x] = escuro; funcao[y][x] = true; };

  for (let i = 0; i < n; i += 1) { pôr(6, i, i % 2 === 0); pôr(i, 6, i % 2 === 0); }
  const localizador = (cx, cy) => {
    for (let dy = -4; dy <= 4; dy += 1) {
      for (let dx = -4; dx <= 4; dx += 1) {
        const x = cx + dx; const y = cy + dy;
        if (x >= 0 && x < n && y >= 0 && y < n) {pôr(x, y, Math.max(Math.abs(dx), Math.abs(dy)) !== 2 && Math.max(Math.abs(dx), Math.abs(dy)) !== 4);}
      }
    }
  };
  localizador(3, 3); localizador(n - 4, 3); localizador(3, n - 4);
  if (versao > 1) {
    const num = Math.floor(versao / 7) + 2;
    const passo = versao === 32 ? 26 : Math.ceil((versao * 4 + 4) / (num * 2 - 2)) * 2;
    const pos = [6];
    for (let p = n - 7; pos.length < num; p -= passo) {pos.splice(1, 0, p);}
    pos.forEach((cx, i) => pos.forEach((cy, j) => {
      if ((i === 0 && j === 0) || (i === 0 && j === num - 1) || (i === num - 1 && j === 0)) {return;}
      for (let dy = -2; dy <= 2; dy += 1) {for (let dx = -2; dx <= 2; dx += 1) {pôr(cx + dx, cy + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);}}
    }));
  }
  // áreas de formato (reservadas; escritas depois) e versão
  desenharFormato(m, funcao, n, 0, 0);
  if (versao >= 7) {
    let r = versao;
    for (let i = 0; i < 12; i += 1) {r = (r << 1) ^ ((r >>> 11) * 0x1f25);}
    const bitsV = (versao << 12) | r;
    for (let i = 0; i < 18; i += 1) {
      const c = bit(bitsV, i);
      const a = n - 11 + (i % 3);
      const b = Math.floor(i / 3);
      pôr(a, b, c); pôr(b, a, c);
    }
  }
  return { m, funcao, n };
}

function desenharFormato(m, funcao, n, ecc, mascara, escrever = false) {
  const dados = (FORMATO_BITS[Object.keys(ECC)[ecc]] << 3) | mascara;
  let r = dados;
  for (let i = 0; i < 10; i += 1) {r = (r << 1) ^ ((r >>> 9) * 0x537);}
  const bits = ((dados << 10) | r) ^ 0x5412;
  const pôr = (x, y, v) => { if (escrever) {m[y][x] = v;} funcao[y][x] = true; };
  for (let i = 0; i <= 5; i += 1) {pôr(8, i, bit(bits, i));}
  pôr(8, 7, bit(bits, 6)); pôr(8, 8, bit(bits, 7)); pôr(7, 8, bit(bits, 8));
  for (let i = 9; i < 15; i += 1) {pôr(14 - i, 8, bit(bits, i));}
  for (let i = 0; i < 8; i += 1) {pôr(n - 1 - i, 8, bit(bits, i));}
  for (let i = 8; i < 15; i += 1) {pôr(8, n - 15 + i, bit(bits, i));}
  pôr(8, n - 8, true);
}

function colocarDados(m, funcao, n, codewords) {
  let i = 0;
  for (let direita = n - 1; direita >= 1; direita -= 2) {
    if (direita === 6) {direita = 5;}
    for (let v = 0; v < n; v += 1) {
      for (let j = 0; j < 2; j += 1) {
        const x = direita - j;
        const sobe = ((direita + 1) & 2) === 0;
        const y = sobe ? n - 1 - v : v;
        if (!funcao[y][x] && i < codewords.length * 8) {
          m[y][x] = bit(codewords[i >>> 3], 7 - (i & 7));
          i += 1;
        }
      }
    }
  }
}

const MASCARAS = [
  (x, y) => (x + y) % 2 === 0,
  (x, y) => y % 2 === 0,
  (x, y) => x % 3 === 0,
  (x, y) => (x + y) % 3 === 0,
  (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0,
  (x, y) => ((x * y) % 2) + ((x * y) % 3) === 0,
  (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0,
  (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0,
];
function aplicarMascara(m, funcao, n, k) {
  for (let y = 0; y < n; y += 1) {for (let x = 0; x < n; x += 1) {if (!funcao[y][x] && MASCARAS[k](x, y)) {m[y][x] = !m[y][x];}}}
}

function penalizacao(m, n) {
  let r = 0;
  const linha = l => {
    let corrida = 1;
    for (let i = 1; i < n; i += 1) {
      if (l[i] === l[i - 1]) { corrida += 1; if (corrida === 5) {r += 3;} else if (corrida > 5) {r += 1;} } else {corrida = 1;}
    }
  };
  for (let y = 0; y < n; y += 1) {linha(m[y]);}
  for (let x = 0; x < n; x += 1) {linha(m.map(l => l[x]));}
  for (let y = 0; y < n - 1; y += 1) {for (let x = 0; x < n - 1; x += 1) {if (m[y][x] === m[y][x + 1] && m[y][x] === m[y + 1][x] && m[y][x] === m[y + 1][x + 1]) {r += 3;}}}
  const padrao = [true, false, true, true, true, false, true, false, false, false, false];
  const procura = l => {
    for (let i = 0; i + 11 <= n; i += 1) {
      if (padrao.every((p, k) => l[i + k] === p) || padrao.every((p, k) => l[i + 10 - k] === p)) {r += 40;}
    }
  };
  for (let y = 0; y < n; y += 1) {procura(m[y]);}
  for (let x = 0; x < n; x += 1) {procura(m.map(l => l[x]));}
  const escuros = m.reduce((s, l) => s + l.filter(Boolean).length, 0);
  r += Math.floor(Math.abs(escuros * 20 - n * n * 10) / (n * n)) * 10;
  return r;
}

export function gerarQr(texto, nivel = 'M') {
  if (typeof texto !== 'string' || !texto) {throw new Error('Texto vazio.');}
  const ecc = ECC[nivel];
  const { versao, codewords } = codificar(paraUtf8(texto), ecc);
  const { m, funcao, n } = criarMatriz(versao);
  colocarDados(m, funcao, n, codewords);
  let melhor = null;
  for (let k = 0; k < 8; k += 1) {
    aplicarMascara(m, funcao, n, k);
    desenharFormato(m, funcao, n, ecc, k, true);
    const p = penalizacao(m, n);
    if (!melhor || p < melhor.p) {melhor = { p, k };}
    aplicarMascara(m, funcao, n, k); // desfaz
  }
  aplicarMascara(m, funcao, n, melhor.k);
  desenharFormato(m, funcao, n, ecc, melhor.k, true);
  return { tamanho: n, versao, modulos: m };
}

/** Path SVG com todos os módulos escuros (um só elemento: leve e nítido a qualquer tamanho). */
export function caminhoQr(qr) {
  let d = '';
  qr.modulos.forEach((linha, y) => linha.forEach((escuro, x) => { if (escuro) {d += `M${x} ${y}h1v1h-1z`;} }));
  return d;
}
