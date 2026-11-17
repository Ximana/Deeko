// Formatação partilhada pelo ecrã de "Pra cima deles" (cartão em directo e
// resumo) e pelo detalhe de actividades antigas - assim os números aparecem
// sempre iguais em todo o lado.

const par = n => String(n).padStart(2, '0');

export function formatarTempo(totalSegundos) {
  const h = Math.floor(totalSegundos / 3600);
  const m = Math.floor((totalSegundos % 3600) / 60);
  const s = Math.round(totalSegundos % 60);
  return h > 0 ? `${par(h)}:${par(m)}:${par(s)}` : `${par(m)}:${par(s)}`;
}

export const formatarDistancia = km => km.toFixed(2).replace('.', ',');

// Pace em min/km no formato curto do design ("4,10"); "0" enquanto não há distância.
export function formatarPaceCurto(segundos, km) {
  if (!(km > 0.01) || !(segundos > 0)) return '0';
  const minPorKm = segundos / 60 / km;
  let m = Math.floor(minPorKm);
  let s = Math.round((minPorKm - m) * 60);
  if (s === 60) {
    m += 1;
    s = 0;
  }
  return `${m},${par(s)}`;
}

// Região (centro + delta) que enquadra todo o percurso, para o mapa do resumo.
export function regiaoDoPercurso(pontos) {
  if (!pontos || pontos.length < 2) return undefined;
  // Ciclo em vez de Math.min(...array): com milhares de pontos (actividades longas) o
  // spread rebenta o limite de argumentos.
  let minLat = Infinity;
  let maxLat = -Infinity;
  let minLng = Infinity;
  let maxLng = -Infinity;
  pontos.forEach(p => {
    if (p.latitude < minLat) minLat = p.latitude;
    if (p.latitude > maxLat) maxLat = p.latitude;
    if (p.longitude < minLng) minLng = p.longitude;
    if (p.longitude > maxLng) maxLng = p.longitude;
  });
  const delta = Math.max(maxLat - minLat, (maxLng - minLng) * 0.6, 0.004) * 1.8;
  return {
    latitude: (minLat + maxLat) / 2,
    longitude: (minLng + maxLng) / 2,
    latitudeDelta: delta,
  };
}

// "30 de setembro de 2026 às 18:20"
export function formatarDataHora(iso) {
  const data = new Date(iso);
  const dia = data.toLocaleDateString('pt-PT', { day: '2-digit', month: 'long', year: 'numeric' });
  const hora = data.toLocaleTimeString('pt-PT', { hour: '2-digit', minute: '2-digit' });
  return `${dia} às ${hora}`;
}
