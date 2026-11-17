import Chamada from '@/components/Chamada';
import { FUNCIONALIDADES, BENEFICIOS } from '@/lib/conteudo';
import { metaPagina } from '@/lib/meta';

export const metadata = metaPagina({
  titulo: 'Funcionalidades',
  descricao: 'Actividades com GPS, pontos e níveis, desafios, comunidade, clubes e eventos, e a Fezada: tudo o que a Deeko tem para quem corre, caminha e pedala.',
  caminho: '/funcionalidades/',
});

export default function Funcionalidades() {
  return (
    <>
      <header className="contentor pagina-topo">
        <h1>Funcionalidades</h1>
        <p className="lead">Tudo o que precisas para treinar, jogar com os amigos e ser recompensado, numa só app.</p>
        <ul className="sem-lista atalhos">
          {FUNCIONALIDADES.map(f => <li key={f.id}><a href={`#${f.id}`}>{f.titulo}</a></li>)}
        </ul>
      </header>

      {FUNCIONALIDADES.map((f, i) => (
        <section key={f.id} id={f.id} className={`seccao ${i % 2 ? 'seccao-suave' : ''}`} aria-labelledby={`${f.id}-t`}>
          <div className={`contentor func-detalhe${i % 2 ? ' invertido' : ''}`}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={f.imagem} alt="" width="240" height="240" loading="lazy" className="ilustracao-grande" />
            <div>
              <h2 id={`${f.id}-t`} className="seccao-titulo">{f.titulo}</h2>
              <p className="lead">{f.resumo}</p>
              <ul className="lista-simples">{f.pontos.map(p => <li key={p}>{p}</li>)}</ul>
            </div>
          </div>
        </section>
      ))}

      <section className="seccao" aria-labelledby="sub-t">
        <div className="contentor">
          <h2 id="sub-t" className="seccao-titulo">Com subscrição</h2>
          <p className="lead">A subscrição é opcional. Hoje tira os anúncios; os restantes benefícios só passam a activos quando a funcionalidade existir.</p>
          <ul className="sem-lista beneficios">
            {BENEFICIOS.map(b => (
              <li key={b.id}>
                <h3>{b.titulo} {!b.activo && <span className="selo">Em breve</span>}</h3>
                <p>{b.texto}</p>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <Chamada id="descarregar" />
    </>
  );
}
