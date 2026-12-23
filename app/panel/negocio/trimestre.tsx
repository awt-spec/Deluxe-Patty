import type { CSSProperties } from "react";
import type { Cliente } from "@/lib/crm/cartera";
import { montoClaro } from "@/lib/crm/contable";
import { hayMonto, type Moneda } from "@/lib/crm/dinero";
import type { Resultados, Trato } from "@/lib/crm/resultados";
import {
  avisoDeCasa,
  dineroEnFrase,
  enlaceLista,
  fraseTrimestre,
  monedasCon,
  nombreDe,
  NOMBRE_MONEDA,
  queHacerSinCasa,
  sigueNegociando,
  textoOferta,
} from "@/lib/panel/resultados-reglas";
import { telefonoE164 } from "@/lib/whatsapp/telefono";
import { IconoAlerta, IconoPersonas, IconoTelefono } from "../iconos";
import { BotonEnlace, Chip, Enlace, Nota, Tarjeta, Vacio } from "../ui/piezas";
import { TarjetaPlegable } from "../ui/tarjeta-plegable";
import { Conclusion } from "./piezas";

// Lo que puede entrar y cómo quedaría el trimestre. Es de hoy: no cambia con el periodo. Nunca una probabilidad: solo qué pasa si
// cierran.

const VISTOS = 5;
const VISTOS_SIN_CASA = 3;

export function LoQuePuedeEntrar({ puedeEntrar: { tratos, casaCerrada, todo, historia } }: { puedeEntrar: Resultados["puedeEntrar"] }) {
  return (
    <Tarjeta
      titulo="Lo que puede entrar"
      className="u-resultados-tratos-tarjeta"
      numero={tratos.length || null}
      apoyo="Tu comisión si cierran los que negocian hoy"
      accion={
        <span className="u-solo-pc">
          <Enlace href="/panel/clientes?etapa=negociando">Ver en Clientes</Enlace>
        </span>
      }
      sinRelleno
      pie={
        hayMonto(todo) ? (
          <>
            Si cierran todos entran <strong>{dineroEnFrase(todo)}</strong>. Cada casa se cuenta una vez.
            {historia.de > 0 && ` De los que ya negociaron y terminaron, ${historia.cerraron === 1 ? "cerró" : "cerraron"} ${historia.cerraron} de ${historia.de}.`}
          </>
        ) : undefined
      }
    >
      {tratos.length ? (
        <ul className="u-resultados-tratos">
          {tratos.slice(0, VISTOS).map((t) => (
            <UnTrato key={t.cliente.id} t={t} />
          ))}
          {tratos.length > VISTOS && (
            <li className="u-resultados-tratos-mas">
              <Enlace href={enlaceLista("negocian")}>Ver los {tratos.length}</Enlace>
            </li>
          )}
        </ul>
      ) : casaCerrada.length ? (
        <Vacio Icono={IconoPersonas} titulo="Hoy no hay nada por entrar">
          Lo que negocian ya se vendió o se alquiló.
        </Vacio>
      ) : (
        <Vacio Icono={IconoPersonas} titulo="Nadie está negociando hoy">
          Cuando un cliente haga una oferta, aquí ves cuánto te deja.
        </Vacio>
      )}
      <SinCasa clientes={casaCerrada} />
    </Tarjeta>
  );
}

/** Siguen negociando una casa que ya se vendió o se alquiló: no suman hasta que se diga en qué quedaron. */
function SinCasa({ clientes }: { clientes: Cliente[] }) {
  if (!clientes.length) return null;
  return (
    <div className="u-resultados-sin-casa">
      <Nota tono="ambar" Icono={IconoAlerta}>
        <ul className="u-resultados-sin-casa-quienes">
          {clientes.slice(0, VISTOS_SIN_CASA).map((c) => (
            <li key={c.id}>
              <Enlace href={`/panel/clientes/${c.id}`}>
                {nombreDe(c)} {sigueNegociando(c)}
              </Enlace>
            </li>
          ))}
          {clientes.length > VISTOS_SIN_CASA && (
            <li>
              <Enlace href={enlaceLista("casa-cerrada")}>Ver los {clientes.length}</Enlace>
            </li>
          )}
        </ul>
        <p>{queHacerSinCasa(clientes.length)}</p>
      </Nota>
    </div>
  );
}

function UnTrato({ t }: { t: Trato }) {
  const { cliente: c, casa, reservada } = t;
  const aviso = avisoDeCasa(t);
  const nombre = nombreDe(c);
  const telefono = telefonoE164(c.telefono);
  return (
    <li className="u-resultados-trato">
      <div className="u-resultados-trato-quien">
        <Enlace href={`/panel/clientes/${c.id}`}>{nombre}</Enlace>
        <span className="u-suave">{casa ? [casa.titulo, casa.zona].filter(Boolean).join(" · ") : "Falta anotar por cuál casa"}</span>
        <span className="u-suave">{textoOferta(t)}</span>
      </div>
      <div className="u-resultados-trato-comision">
        {c.comision.monto > 0 ? <strong className="u-num">{montoClaro(c.comision.monto, c.comision.moneda)}</strong> : <span className="u-suave">Falta el precio</span>}
      </div>
      <div className="u-resultados-trato-pie">
        {reservada && <Chip tono="verde">Casi seguro</Chip>}
        {aviso && <Chip tono="ambar">{aviso}</Chip>}
        {!reservada && !aviso && <Chip>En negociación</Chip>}
        {c.compiten.length > 0 && <Chip tono="ambar">{c.compiten.length === 1 ? "Otro cliente la quiere" : `${c.compiten.length} más la quieren`}</Chip>}
        {telefono && (
          <span className="u-solo-tel u-resultados-trato-llamar">
            <BotonEnlace href={`tel:${telefono}`} Icono={IconoTelefono} etiqueta={`Llamar a ${nombre}`}>
              Llamar
            </BotonEnlace>
          </span>
        )}
      </div>
    </li>
  );
}

const PARTES = [
  { clave: "ganado", nombre: "Ganado", ayuda: "Lo que ya cerró", color: "var(--u-paso-4)" },
  { clave: "casiSeguro", nombre: "Casi seguro", ayuda: "La casa ya está reservada", color: "var(--u-paso-2)" },
  { clave: "negociando", nombre: "En negociación", ayuda: "Todavía nada firme", color: "var(--u-paso-1)" },
] as const;

export function Trimestre({ trimestre: t, meses }: { trimestre: Resultados["trimestre"]; meses: string }) {
  const monedas = monedasCon(t.total);
  return (
    <TarjetaPlegable
      titulo="Este trimestre"
      className="u-resultados-trimestre"
      id="trimestre"
      apoyo={`${meses}. No cambia con el periodo.`}
      resumen={monedas.length ? `Si todo cierra: ${dineroEnFrase(t.total)}` : "Nada ganado ni en negociación"}
    >
      {monedas.length ? (
        <>
          <table className="u-resultados-cuenta">
            <caption className="u-oculto">El trimestre, por moneda: lo ganado, lo casi seguro y lo que se negocia</caption>
            <thead>
              <tr>
                <td />
                {monedas.map((k) => (
                  <th key={k} scope="col" className="u-resultados-cuenta-moneda">
                    {NOMBRE_MONEDA[k]}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              <tr aria-hidden>
                <td className="u-resultados-cuenta-barra" />
                {monedas.map((k) => (
                  <td key={k} className="u-resultados-cuenta-barra">
                    <Partida t={t} moneda={k} />
                  </td>
                ))}
              </tr>
              {PARTES.map((p) => (
                <tr key={p.clave}>
                  <th scope="row" className="u-resultados-cuenta-que">
                    <span className="u-leyenda-serie" style={{ "--serie": p.color } as CSSProperties}>
                      {p.nombre}
                    </span>
                    <small className="u-suave">{p.ayuda}</small>
                  </th>
                  {monedas.map((k) => (
                    <td key={k} className="u-resultados-cuenta-monto">
                      {t[p.clave][k] > 0 ? montoClaro(t[p.clave][k], k) : <span className="u-suave">—</span>}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <th scope="row" className="u-resultados-cuenta-que" data-total="si">
                  Si todo cierra
                </th>
                {monedas.map((k) => (
                  <td key={k} className="u-resultados-cuenta-monto" data-total="si">
                    {montoClaro(t.total[k], k)}
                  </td>
                ))}
              </tr>
            </tfoot>
          </table>
          <Conclusion>{fraseTrimestre(t)}</Conclusion>
        </>
      ) : (
        <p className="u-suave">Todavía no hay nada ganado ni en negociación en estos tres meses.</p>
      )}
    </TarjetaPlegable>
  );
}

/** Qué parte del total es cada cosa. Cada moneda contra su propio total. */
function Partida({ t, moneda }: { t: Resultados["trimestre"]; moneda: Moneda }) {
  return (
    <span className="u-resultados-partida">
      {PARTES.filter((p) => t[p.clave][moneda] > 0).map((p) => (
        <span key={p.clave} className="u-resultados-partida-parte" style={{ flexGrow: t[p.clave][moneda] / t.total[moneda], background: p.color }} />
      ))}
    </span>
  );
}
