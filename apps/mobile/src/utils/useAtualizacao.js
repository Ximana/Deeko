import { useCallback, useState } from 'react';

/**
 * Pequeno hook para o gesto de "puxar para actualizar" nas listas.
 * Por agora só simula um pedido (setTimeout) - quando os ecrãs estiverem
 * ligados à API real, troca o conteúdo do setTimeout pelo `await` ao
 * serviço correspondente (ex.: `await apiActividades.listar()`).
 */
export default function useAtualizacao(aoActualizar, duracaoMs = 700) {
  const [refreshing, setRefreshing] = useState(false);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    setTimeout(() => {
      aoActualizar?.();
      setRefreshing(false);
    }, duracaoMs);
  }, [aoActualizar, duracaoMs]);

  return [refreshing, onRefresh];
}
