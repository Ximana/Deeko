/**
 * Dados de localização usados no onboarding: países (com indicativo
 * telefónico) e províncias de Angola.
 *
 * Angola tem 21 províncias desde a nova divisão político-administrativa
 * (Lei n.º 14/24). Se a lista oficial mudar, altera só `PROVINCIAS_ANGOLA`.
 */

export const PAIS_PADRAO = 'AO';

export const PROVINCIAS_ANGOLA = [
  'Bengo', 'Benguela', 'Bié', 'Cabinda', 'Cuando', 'Cubango', 'Cuanza Norte',
  'Cuanza Sul', 'Cunene', 'Huambo', 'Huíla', 'Icolo e Bengo', 'Luanda',
  'Lunda Norte', 'Lunda Sul', 'Malanje', 'Moxico', 'Moxico Leste', 'Namibe',
  'Uíge', 'Zaire',
];

// [código ISO, nome em português, indicativo telefónico]
const LISTA = [
  ['AO', 'Angola', '+244'], ['ZA', 'África do Sul', '+27'], ['DE', 'Alemanha', '+49'],
  ['AR', 'Argentina', '+54'], ['AU', 'Austrália', '+61'], ['AT', 'Áustria', '+43'],
  ['BE', 'Bélgica', '+32'], ['BR', 'Brasil', '+55'], ['CV', 'Cabo Verde', '+238'],
  ['CA', 'Canadá', '+1'], ['CL', 'Chile', '+56'], ['CN', 'China', '+86'],
  ['CO', 'Colômbia', '+57'], ['CG', 'Congo', '+242'], ['CD', 'Congo (R. D.)', '+243'],
  ['KR', 'Coreia do Sul', '+82'], ['CI', 'Costa do Marfim', '+225'], ['HR', 'Croácia', '+385'],
  ['DK', 'Dinamarca', '+45'], ['EG', 'Egipto', '+20'], ['AE', 'Emirados Árabes Unidos', '+971'],
  ['ES', 'Espanha', '+34'], ['US', 'Estados Unidos', '+1'], ['FI', 'Finlândia', '+358'],
  ['FR', 'França', '+33'], ['GA', 'Gabão', '+241'], ['GH', 'Gana', '+233'],
  ['GR', 'Grécia', '+30'], ['GW', 'Guiné-Bissau', '+245'], ['GQ', 'Guiné Equatorial', '+240'],
  ['NL', 'Países Baixos', '+31'], ['IN', 'Índia', '+91'], ['IE', 'Irlanda', '+353'],
  ['IT', 'Itália', '+39'], ['JP', 'Japão', '+81'], ['KE', 'Quénia', '+254'],
  ['LU', 'Luxemburgo', '+352'], ['MW', 'Malawi', '+265'], ['MA', 'Marrocos', '+212'],
  ['MU', 'Maurícia', '+230'], ['MX', 'México', '+52'], ['MZ', 'Moçambique', '+258'],
  ['NA', 'Namíbia', '+264'], ['NG', 'Nigéria', '+234'], ['NO', 'Noruega', '+47'],
  ['NZ', 'Nova Zelândia', '+64'], ['PL', 'Polónia', '+48'], ['PT', 'Portugal', '+351'],
  ['GB', 'Reino Unido', '+44'], ['CZ', 'República Checa', '+420'], ['RO', 'Roménia', '+40'],
  ['RW', 'Ruanda', '+250'], ['RU', 'Rússia', '+7'], ['ST', 'São Tomé e Príncipe', '+239'],
  ['SN', 'Senegal', '+221'], ['SE', 'Suécia', '+46'], ['CH', 'Suíça', '+41'],
  ['TL', 'Timor-Leste', '+670'], ['TZ', 'Tanzânia', '+255'], ['TR', 'Turquia', '+90'],
  ['UA', 'Ucrânia', '+380'], ['UG', 'Uganda', '+256'], ['UY', 'Uruguai', '+598'],
  ['VE', 'Venezuela', '+58'], ['ZM', 'Zâmbia', '+260'], ['ZW', 'Zimbabué', '+263'],
];

/** Bandeira em emoji, calculada a partir do código ISO (sem imagens extra). */
export function bandeira(iso) {
  return String(iso)
    .toUpperCase()
    .replace(/./g, c => String.fromCodePoint(127397 + c.charCodeAt(0)));
}

/** Remove acentos e passa a minúsculas - para pesquisas tolerantes. */
export function normalizar(texto) {
  return String(texto ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

// Angola primeiro (país padrão), depois ordem alfabética sem acentos.
export const PAISES = LISTA
  .map(([iso, nome, ddi]) => ({ iso, nome, ddi, bandeira: bandeira(iso) }))
  .sort((a, b) => {
    if (a.iso === PAIS_PADRAO) return -1;
    if (b.iso === PAIS_PADRAO) return 1;
    const na = normalizar(a.nome);
    const nb = normalizar(b.nome);
    return na < nb ? -1 : na > nb ? 1 : 0;
  });

export function obterPais(iso) {
  return PAISES.find(p => p.iso === iso) ?? PAISES[0];
}
