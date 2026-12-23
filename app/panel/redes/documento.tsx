import { bloques, trozos } from "@/lib/panel/markdown";

/** Un trozo de la estrategia (párrafos, listas y tablas), con la letra del panel. Lo que no sea eso sale como texto. */
export function Documento({ texto }: { texto: string }) {
  return (
    <div className="u-redes-documento">
      {bloques(texto).map((b, i) => {
        if (b.tipo === "lista") {
          return (
            <ul key={i} className="u-redes-lista">
              {b.items.map((x, j) => (
                <li key={j} className="u-redes-lista-punto" data-punto="si">
                  <span>
                    <Linea texto={x} />
                  </span>
                </li>
              ))}
            </ul>
          );
        }
        if (b.tipo === "tabla") {
          return (
            <dl key={i} className="u-redes-parejas">
              {b.filas.map(([nombre, ...resto], j) => (
                <div key={j} className="u-redes-pareja">
                  <dt className="u-redes-pareja-nombre">
                    <Linea texto={nombre ?? ""} />
                  </dt>
                  <dd className="u-suave">
                    <Linea texto={resto.filter(Boolean).join(" · ")} />
                  </dd>
                </div>
              ))}
            </dl>
          );
        }
        return (
          <p key={i}>
            <Linea texto={b.texto} />
          </p>
        );
      })}
    </div>
  );
}

const Linea = ({ texto }: { texto: string }) =>
  trozos(texto).map((t, i) => (t.tipo === "negrita" ? <strong key={i}>{t.texto}</strong> : <span key={i}>{t.tipo === "imagen" ? t.alt : t.texto}</span>));
