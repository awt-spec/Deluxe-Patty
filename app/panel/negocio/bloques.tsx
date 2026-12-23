import type { CSSProperties } from "react";
import type { Resultados } from "@/lib/crm/resultados";
import {
  cuantos,
  diasHastaCerrar,
  dondeSePerdieron,
  enlaceLista,
  enLista,
  fraseOrigenes,
  frasePasos,
  frasePerdidos,
  fraseVisitas,
  llegaronYCerraron,
  nombreDe,
  type OrigenAnuncio,
} from "@/lib/panel/resultados-reglas";
import { IconoAgenda, IconoPersonas } from "../iconos";
import { Dato, Datos, Enlace, Vacio } from "../ui/piezas";
import { Preguntar } from "../ui/preguntar";
import { TarjetaPlegable } from "../ui/tarjeta-plegable";
import { Conclusion, Dinero } from "./piezas";

// Los bloques que explican las cifras de arriba. En el teléfono llegan plegados, con su cifra a la vista.

// --- Hasta dónde llegan -------------------------------------------------------------------------------------------

export function HastaDonde({ r, sinAnotar }: { r: Resultados; sinAnotar: number }) {
  const { pasos } = r;
  const llegaron = pasos[0]!.n;
  const cerraron = pasos.at(-1)!.n;
  return (
    <TarjetaPlegable
      titulo="Hasta dónde llegan"
      className="u-resultados-pasos-tarjeta"
      id="pasos"
      dataPatty="resultados-pasos"
      apoyo="Los clientes que llegaron en este periodo"
      resumen={llegaronYCerraron(llegaron, cerraron)}
      pie={<Preguntar pregunta="¿Qué puedo hacer para cerrar más?" />}
    >
      {llegaron ? (
        <ol className="u-resultados-pasos">
          {pasos.map((p, i) => {
            const quedaron = p.paso === "cerro" ? 0 : p.siguen.length + p.perdidos.length;
            return (
              <li key={p.paso} className="u-resultados-paso">
                <span className="u-resultados-paso-nombre">{p.nombre}</span>
                <span className="u-barra-pista" aria-hidden>
                  <span className="u-barra-valor" data-cero={p.n === 0 ? "si" : undefined} style={{ width: `${(p.n / llegaron) * 100}%`, "--barra": `var(--u-paso-${i + 1})` } as CSSProperties} />
                </span>
                <span className="u-resultados-paso-cuantos">
                  {p.n > 0 ? (
                    <Enlace href={enlaceLista(`paso-${p.paso}`)}>
                      {i === 0 ? p.n : `${p.n} de ${llegaron}`}
                      <span className="u-oculto">: {p.nombre.toLowerCase()}</span>
                    </Enlace>
                  ) : (
                    `0 de ${llegaron}`
                  )}
                </span>
                <span className="u-resultados-paso-quedaron">{quedaron > 0 && <Enlace href={enlaceLista(`quedaron-${p.paso}`)}>{cuantos(quedaron, "no pasó de aquí", "no pasaron de aquí")}</Enlace>}</span>
              </li>
            );
          })}
        </ol>
      ) : (
        <Vacio Icono={IconoPersonas} titulo="Nadie llegó en este periodo">
          Elige un periodo más largo para ver hasta dónde llegan tus clientes.
        </Vacio>
      )}
      <Conclusion>{frasePasos(pasos)}</Conclusion>
      {sinAnotar > 0 && (
        <p className="u-resultados-pendiente">
          <span className="u-suave">
            {sinAnotar === 1 ? "Una visita ya pasó y no dice cómo salió: aquí no cuenta" : `${sinAnotar} visitas ya pasaron y no dicen cómo salieron: aquí no cuentan`} hasta que lo anotes.
          </span>
          <Enlace href={enlaceLista("sin-anotar")}>{sinAnotar === 1 ? "Verla" : "Ver cuáles"}</Enlace>
        </p>
      )}
    </TarjetaPlegable>
  );
}

// --- De dónde vienen ----------------------------------------------------------------------------------------------

export function DeDondeVienen({ r, anuncios }: { r: Resultados; anuncios: OrigenAnuncio[] }) {
  const { origenes } = r;
  const conCierres = origenes.filter((o) => o.cerraron > 0);
  return (
    <TarjetaPlegable
      titulo="De dónde vienen los que cierran"
      className="u-resultados-origenes-tarjeta"
      id="origenes"
      dataPatty="resultados-origenes"
      apoyo="Lo que pasó en este periodo con los de cada lugar"
      resumen={conCierres.length ? enLista(conCierres.slice(0, 2).map((o) => `${o.nombre}: ${o.cerraron}`)) : origenes.length ? "Ninguno ha cerrado en este periodo" : "Sin movimiento en este periodo"}
      sinRelleno
    >
      {origenes.length ? (
        <table className="u-resultados-origenes">
          <caption className="u-oculto">Clientes por origen</caption>
          <thead className="u-resultados-origenes-cabeza">
            <tr>
              {["De dónde", "Llegaron", "Vieron casa", "Cerraron", "Tu comisión"].map((t, i) => (
                <th key={t} scope="col" className="u-resultados-tabla-titulo" data-lado={i ? "derecha" : undefined}>
                  {t}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {origenes.map((o) => (
              <tr key={o.origen} className="u-resultados-origen">
                <th scope="row" className="u-resultados-origen-nombre">
                  <Enlace href={enlaceLista(`origen-${o.origen}`)}>{o.nombre}</Enlace>
                  {o.origen === "anuncio" && anuncios.some((a) => a.id) && <Enlace href={enlaceLista("anuncios")}>Ver por anuncio</Enlace>}
                </th>
                <td className="u-resultados-origen-n" data-nombre="llegaron">
                  {o.llegaron || "—"}
                </td>
                <td className="u-resultados-origen-n" data-nombre="vieron casa">
                  {o.vieron || "—"}
                </td>
                <td className="u-resultados-origen-n" data-nombre="cerraron">
                  {o.cerraron || "—"}
                </td>
                <td className="u-resultados-origen-comision">
                  <Dinero de={o.ganado} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <Vacio Icono={IconoPersonas} titulo="Sin clientes en este periodo">
          Nadie llegó, vio una casa ni cerró en estos días.
        </Vacio>
      )}
      {fraseOrigenes(origenes, r.cierres.filas) && (
        <div className="u-resultados-con-margen">
          <Conclusion>{fraseOrigenes(origenes, r.cierres.filas)}</Conclusion>
        </div>
      )}
    </TarjetaPlegable>
  );
}

// --- Por qué se pierden -------------------------------------------------------------------------------------------

/** Con pocos, sus nombres dicen más que una cuenta. */
const NOMBRES = 3;

export function PorQueSePierden({ perdidos }: { perdidos: Resultados["perdidos"] }) {
  const { clientes, motivos } = perdidos;
  const primero = motivos.find((m) => m.motivo);
  return (
    <TarjetaPlegable
      titulo="Por qué se pierden"
      className="u-resultados-perdidos-tarjeta"
      id="perdidos"
      dataPatty="resultados-perdidos"
      apoyo="Los que diste por perdidos en este periodo"
      resumen={clientes.length ? [cuantos(clientes.length, "se perdió", "se perdieron"), primero?.motivo].filter(Boolean).join(" · ") : "Nadie se perdió en este periodo"}
    >
      {clientes.length ? (
        <ul className="u-resultados-motivos">
          {motivos.map((m, i) => (
            <li key={m.motivo ?? "sin"} className="u-resultados-motivo">
              <span className="u-resultados-motivo-que">
                <Enlace href={enlaceLista(m.motivo ? `motivo-${i}` : "sin-motivo")}>{m.motivo ?? "Sin motivo anotado"}</Enlace>
                <span className="u-num">
                  {m.clientes.length} de {clientes.length}
                </span>
              </span>
              <span className="u-suave">
                {m.clientes.length <= NOMBRES ? `${enLista(m.clientes.map(nombreDe))}. ` : ""}
                {dondeSePerdieron(m.enPaso)}
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <Vacio Icono={IconoPersonas} titulo="Nadie se perdió en este periodo">
          Cuando des a alguien por perdido, aquí sale el motivo que le anotes.
        </Vacio>
      )}
      <Conclusion>{frasePerdidos(perdidos)}</Conclusion>
    </TarjetaPlegable>
  );
}

// --- Tiempo y esfuerzo --------------------------------------------------------------------------------------------

export function TiempoYEsfuerzo({ esfuerzo }: { esfuerzo: Resultados["esfuerzo"] }) {
  const { dias, visitas, noLlegaron } = esfuerzo;
  const tardo = [
    { nombre: "Días hasta cerrar una venta", corto: "Ventas", dias: diasHastaCerrar(dias.ventas) },
    { nombre: "Días hasta cerrar un alquiler", corto: "Alquileres", dias: diasHastaCerrar(dias.alquileres) },
  ].flatMap(({ dias, ...x }) => (dias ? [{ ...x, ...dias }] : []));
  const nada = !tardo.length && !visitas.cierres && !noLlegaron.de;
  return (
    <TarjetaPlegable
      titulo="Tiempo y esfuerzo"
      className="u-resultados-esfuerzo-tarjeta"
      id="esfuerzo"
      dataPatty="resultados-esfuerzo"
      apoyo="Desde que llega un cliente hasta que cierra"
      resumen={tardo.length ? tardo.map((x) => `${x.corto}: ${x.valor}`).join(" · ") : noLlegaron.de ? `No llegaron a ${noLlegaron.n} de ${noLlegaron.de} visitas` : "Sin cierres ni visitas en este periodo"}
    >
      {nada ? (
        <Vacio Icono={IconoAgenda} titulo="Sin cierres ni visitas en este periodo" />
      ) : (
        <>
          <Datos columnas={1}>
            {tardo.map((x) => (
              <Dato key={x.corto} nombre={x.nombre}>
                {x.valor}
                <small className="u-resultados-explica">{x.nota}</small>
              </Dato>
            ))}
            {visitas.cierres > 0 && (
              <Dato nombre="Visitas de los que cerraron">
                {cuantos(visitas.hechas, "visita", "visitas")} en {cuantos(visitas.cierres, "cierre", "cierres")}
              </Dato>
            )}
            {noLlegaron.de > 0 && (
              <Dato nombre="El cliente no llegó a la visita">
                {noLlegaron.n > 0 ? (
                  <Enlace href={enlaceLista("no-llegaron")}>
                    {noLlegaron.n} de {noLlegaron.de}
                    <span className="u-oculto"> visitas</span>
                  </Enlace>
                ) : (
                  `Ninguna de ${noLlegaron.de}`
                )}
              </Dato>
            )}
          </Datos>
          <Conclusion>{fraseVisitas(noLlegaron)}</Conclusion>
        </>
      )}
    </TarjetaPlegable>
  );
}
