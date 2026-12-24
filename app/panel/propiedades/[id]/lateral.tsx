"use client";

import Link from "next/link";
import { useState } from "react";
import { cuantasCasas } from "@/lib/crm/lista-casas";
import { Barras, Enlace, FotoRedonda, Tarjeta, Vacio } from "../../ui/piezas";
import { IconoPersonas } from "../../iconos";
import { useFicha } from "./contexto";

const A_LA_VISTA = 4;

/** Clientes que buscan algo así y no han preguntado por ella, con el botón para mandársela. */
export function LeSirveA() {
  const { f, mandar, mandando } = useFicha();
  const [todos, setTodos] = useState(false);
  if (f.casa.estado !== "activa") return null;
  const quedan = f.sirve.length - A_LA_VISTA;
  return (
    <Tarjeta id="sirve" className="u-casa-sirve" titulo="A quién más le sirve" numero={f.sirve.length} sinRelleno dataPatty="casa-clientes">
      {f.sirve.length === 0 ? (
        <Vacio Icono={IconoPersonas} titulo="A nadie más, por ahora">
          Aquí salen los clientes que buscan algo como esta casa. Mientras más anotes de lo que busca cada uno, mejor los encuentra {f.asistente}.
        </Vacio>
      ) : (
        <>
          <ul className="u-casa-personas">
            {(todos ? f.sirve : f.sirve.slice(0, A_LA_VISTA)).map((c) => (
              <li key={c.id} className="u-casa-persona">
                <FotoRedonda nombre={c.nombre} telefono={c.telefono} tamano="chico" />
                <div className="u-casa-persona-texto">
                  <Link href={`/panel/clientes/${c.id}`} className="u-casa-persona-nombre" title={c.nombre}>
                    {c.nombre}
                  </Link>
                  <p className="u-suave">{c.propuesta ?? c.busca}</p>
                </div>
                <button
                  type="button"
                  className="u-boton"
                  data-tamano="chico"
                  data-tipo={c.propuesta ? undefined : "suave"}
                  aria-label={`${c.propuesta ? "Mandársela otra vez" : "Mandársela"} a ${c.nombre}`}
                  disabled={mandando !== null}
                  onClick={() => mandar(c.id)}
                >
                  {mandando?.cliente === c.id ? "Abriendo…" : c.propuesta ? "Otra vez" : "Mandársela"}
                </button>
              </li>
            ))}
          </ul>
          {quedan > 0 && (
            <div className="u-casa-ver-mas">
              <button type="button" className="u-enlace" aria-expanded={todos} onClick={() => setTodos((t) => !t)}>
                {todos ? "Ver menos" : `Ver los ${f.sirve.length}`}
              </button>
            </div>
          )}
        </>
      )}
    </Tarjeta>
  );
}

/** El precio por metro contra las otras de la corredora, con lo que ha pasado con cada una. No es un avalúo y se dice. */
export function Comparacion() {
  const { f } = useFicha();
  const { porM2 } = f.casa;
  if (f.cerrada) return null;
  const conMetro = f.comparables.filter((c) => c.porM2 !== null);
  const otras = conMetro.filter((c) => !c.esta).length;
  return (
    <Tarjeta id="comparacion" className="u-casa-otras" titulo="Contra tus otras casas" apoyo={otras > 0 ? `Precio por m² de ${porM2.base === "terreno" ? "terreno" : "construcción"}` : undefined}>
      {porM2.valor === null || otras === 0 ? (
        <p className="u-suave">
          {porM2.valor === null ? `${porM2.nota}. ` : "No tienes otra parecida en oferta para compararla. "}
          {porM2.valor === null && (
            <Enlace href={f.casa.precio === null ? "#datos-precio" : "#datos-medidas"}>{f.casa.precio === null ? "Ponerle precio" : "Anotar los metros"}</Enlace>
          )}
        </p>
      ) : (
        <>
          {porM2.comparacion && <p className="u-casa-compara">{porM2.comparacion.texto}</p>}
          <Barras
            etiqueta="Precio por metro de tus casas parecidas"
            filas={conMetro.map((c) => ({
              clave: c.id,
              nombre: (
                <>
                  <span className="u-corto" data-esta={c.esta ? "si" : undefined}>
                    {c.esta ? "Esta casa" : c.titulo}
                  </span>
                  <small className="u-casa-celda-apoyo">
                    {c.dias === 1 ? "1 día" : `${c.dias} días`} · {c.visitas === 1 ? "1 visita" : `${c.visitas} visitas`}
                  </small>
                </>
              ),
              valor: c.porM2 ?? 0,
              texto: c.texto,
              href: c.esta ? undefined : `/panel/propiedades/${c.id}`,
              color: c.esta ? "var(--u-serie-1)" : "var(--u-borde-fuerte)",
            }))}
          />
          <p className="u-suave">Solo contra {otras === 1 ? "otra tuya" : `otras ${cuantasCasas(otras)} tuyas`}: no es un avalúo.</p>
        </>
      )}
    </Tarjeta>
  );
}
