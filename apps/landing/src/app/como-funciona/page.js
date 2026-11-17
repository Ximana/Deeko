import Link from 'next/link';
import Chamada from '@/components/Chamada';
import { NIVEIS, PASSOS } from '@/lib/conteudo';
import { REGRAS, ACTIVIDADES } from '@/lib/pontos';
import { formatarInteiro } from '@/lib/formatos';
import { metaPagina } from '@/lib/meta';

export const metadata = metaPagina({
  titulo: 'Como funciona',
  descricao: 'Como a Deeko valida as tuas actividades, quantos pontos paga por cada quilómetro, como se sobe de nível e que limites protegem o jogo.',
  caminho: '/como-funciona/',
});

export default function ComoFunciona() {
  const r = REGRAS;
  const tabela = [
    ['Corrida', `${r.pontosPorKm.CORRIDA} pontos por km`],
    ['Caminhada', `${r.pontosPorKm.CAMINHADA} pontos por km`],
    ['Ciclismo', `${r.pontosPorKm.CICLISMO} pontos por km`],
    ['Tempo em movimento', `${r.pontosPorMinuto} ponto por minuto`],
    ['Actividade concluída', `${r.pontosPorActividadeConcluida} pontos`],
    ['Consistência', `${r.consistencia.pontos} pontos de bónus, a partir de ${r.consistencia.diasSeguidosMinimo} dias seguidos (1.ª actividade do dia)`],
    ['Actividade patrocinada', `Bónus de ${Math.round((r.multiplicadorPatrocinada - 1) * 100)}% sobre os pontos da actividade`],
    ['Desafio cumprido', `${r.pontosPorDesafio} pontos`],
    ['Participação num evento', `${r.pontosPorParticipacaoEvento} pontos (com check-in)`],
    ['Convite', `${r.convite.pontosConvidante} pontos para quem convida e ${r.convite.pontosConvidado} para quem entra, depois da 1.ª actividade válida`],
  ];
  return (
    <>
      <header className="contentor pagina-topo">
        <h1>Como funciona</h1>
        <p className="lead">Regras simples e iguais para todos. O servidor confirma cada actividade antes de pagar um único ponto.</p>
      </header>

      <section className="seccao" aria-labelledby="passos-t">
        <div className="contentor">
          <h2 id="passos-t" className="seccao-titulo">O caminho de um ponto</h2>
          <ol className="passos">
            {PASSOS.map((p, i) => (
              <li key={p.titulo}><span className="passo-n" aria-hidden="true">{i + 1}</span><h3>{p.titulo}</h3><p>{p.texto}</p></li>
            ))}
          </ol>
        </div>
      </section>

      <section className="seccao seccao-suave" aria-labelledby="tabela-t">
        <div className="contentor">
          <h2 id="tabela-t" className="seccao-titulo">Quanto paga cada coisa</h2>
          <p className="lead">São os valores actuais. A equipa Deeko pode ajustá-los e a app mostra sempre o valor final de cada actividade.</p>
          <div className="tabela-rolar">
            <table className="tabela">
              <caption className="so-leitores">Pontos por tipo de actividade e bónus</caption>
              <thead><tr><th scope="col">O quê</th><th scope="col">Quanto vale</th></tr></thead>
              <tbody>{tabela.map(([a, b]) => <tr key={a}><th scope="row">{a}</th><td>{b}</td></tr>)}</tbody>
            </table>
          </div>
          <p className="seccao-ligacao"><Link href="/">Experimenta a calculadora na página inicial</Link></p>
        </div>
      </section>

      <section className="seccao" aria-labelledby="limites-t">
        <div className="contentor duas-colunas">
          <div>
            <h2 id="limites-t" className="seccao-titulo">Limites para o jogo ser justo</h2>
            <p>Deixar uma actividade a gravar durante dois dias não deve pagar milhares de pontos. Por isso há tectos:</p>
            <ul className="lista-simples">
              <li>No máximo {r.limites.minutosMaxPorActividade} minutos contam por actividade.</li>
              <li>No máximo {formatarInteiro(r.limites.pontosMaxPorActividade)} pontos por actividade.</li>
              <li>No máximo {formatarInteiro(r.limites.pontosMaxPorDia)} pontos por dia.</li>
              <li>Os pontos de convites não contam para o ranking: não se chega ao topo só a convidar.</li>
            </ul>
          </div>
          <div>
            <h2 className="seccao-titulo">O que o servidor verifica</h2>
            <p>Cada actividade é recalculada a partir do percurso, não do que o telemóvel diz. A Deeko procura:</p>
            <ul className="lista-simples">
              <li>velocidades impossíveis para {ACTIVIDADES.map(a => a.nome.toLowerCase()).join(', ')};</li>
              <li>saltos de posição (teletransporte);</li>
              <li>sinais de GPS falso.</li>
            </ul>
            <p>Uma actividade sinalizada não paga distância nem bónus, e a equipa pode revê-la.</p>
          </div>
        </div>
      </section>

      <section className="seccao seccao-suave" aria-labelledby="niveis-t">
        <div className="contentor">
          <h2 id="niveis-t" className="seccao-titulo">Níveis</h2>
          <p className="lead">O nível depende só dos quilómetros percorridos em actividades válidas. Sobem contigo e não descem quando gastas pontos.</p>
          <div className="tabela-rolar">
            <table className="tabela">
              <caption className="so-leitores">Níveis e quilómetros necessários</caption>
              <thead><tr><th scope="col">Nível</th><th scope="col">A partir de</th></tr></thead>
              <tbody>{NIVEIS.map(n => <tr key={n.chave}><th scope="row">{n.nome}</th><td>{n.km === 0 ? 'Ao criares a conta' : `${formatarInteiro(n.km)} km`}</td></tr>)}</tbody>
            </table>
          </div>
          <p className="mudo">Referência: quem corre 15 km por semana chega a Kota em cerca de 3 semanas e a Duro em cerca de 6 meses.</p>
        </div>
      </section>

      <Chamada id="descarregar" />
    </>
  );
}
