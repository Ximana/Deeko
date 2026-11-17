import BotoesLoja from './BotoesLoja';

/** Faixa final com o convite a descarregar. */
export default function Chamada({ id, titulo = 'Começa pelo próximo quilómetro.', texto = 'Cria a conta, grava a primeira actividade e vê os teus pontos a subir.' }) {
  return (
    <section className="chamada" id={id} aria-labelledby={`${id ?? 'chamada'}-t`}>
      <div className="contentor chamada-miolo">
        <div>
          <h2 id={`${id ?? 'chamada'}-t`}>{titulo}</h2>
          <p>{texto}</p>
        </div>
        <BotoesLoja escuro />
      </div>
    </section>
  );
}
