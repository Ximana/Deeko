const MINUTO = 60 * 1000;
const HORA = 60 * MINUTO;
const DIA = 24 * HORA;

/**
 * "Agora mesmo", "Há 5 min", "Há 3 h", "Ontem", "Há 4 dias" ou a data (dd/mm/aaaa) se for há mais de uma semana.
 * `agora` é injectável para os testes.
 */
export function tempoRelativo(iso, agora = Date.now()) {
  if (!iso) return 'Sem registo';
  const instante = new Date(iso).getTime();
  if (Number.isNaN(instante)) return 'Sem registo';
  const diferenca = Math.max(0, agora - instante);
  if (diferenca < 2 * MINUTO) return 'Agora mesmo';
  if (diferenca < HORA) return `Há ${Math.floor(diferenca / MINUTO)} min`;
  if (diferenca < DIA) return `Há ${Math.floor(diferenca / HORA)} h`;
  const dias = Math.floor(diferenca / DIA);
  if (dias === 1) return 'Ontem';
  if (dias < 7) return `Há ${dias} dias`;
  return new Date(instante).toLocaleDateString('pt-PT');
}

export default tempoRelativo;
