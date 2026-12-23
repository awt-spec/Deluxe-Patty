import type { ReactNode } from "react";
import { fechaIso, fechaLocal } from "@/lib/agenda/tiempo";
import { montoContable, porcentaje } from "@/lib/crm/contable";
import { montoExacto, type Moneda } from "@/lib/crm/dinero";
import type { FilaCierre, Resultados } from "@/lib/crm/resultados";
import { paraBuscar } from "@/lib/panel/formato-panel";
import { contraLoQuePide, cuantos, diaCorto, enlaceLista, fraseCierres, fraseMeses, mayuscula, monedasCon, nombreDe, NOMBRE_MONEDA, nombreOrigen, totalesDeCierres, type Base } from "@/lib/panel/resultados-reglas";
import { IconoCheck, IconoResumen } from "../iconos";
import { BotonEnlace, Enlace, Tarjeta, Vacio } from "../ui/piezas";
import { CeldaPrincipal, Tabla, type ColumnaTabla, type FilaTabla } from "../ui/tabla";
import { enlaceResultados } from "./filtros";
import { GraficaMeses, type MesDibujado } from "./meses";
import { Conclusion } from "./piezas";

// --- Comisiones por mes ------------------------------------------------------------------------------------------

export function ComisionesPorMes({ base: { r, tipo, zona } }: { base: Base }) {
  const total = { USD: 0, CRC: 0 };
  for (const m of r.meses) {
    total.USD += m.ganado.USD;
    total.CRC += m.ganado.CRC;
  }
  const monedas = monedasCon(total);
  const [desde, hasta] = [r.rango.desde, new Date(r.rango.hasta.getTime() - 1)].map((d) => fechaIso(fechaLocal(d, zona)).slice(0, 7));
  const meses: MesDibujado[] = r.meses.map((m, i) => {
    const anio = Number(m.clave.slice(0, 4));
    return {
      clave: m.clave,
      nombre: `${mayuscula(m.nombre)} de ${anio}`,
      corto: m.nombre.slice(0, 3),
      anio: i === 0 || m.nombre === "enero" ? anio : null,
      ganado: m.ganado,
      cierres: m.cierres,
      enCurso: m.enCurso,
      elegido: m.clave >= desde! && m.clave <= hasta!,
    };
  });
  // Si el periodo es el año entero, marcar los doce no dice nada.
  const todos = meses.every((m) => m.elegido);
  const deQue = tipo === "ventas" ? " por ventas" : tipo === "alquileres" ? " por alquileres" : "";

  return (
    <Tarjeta titulo="Comisiones por mes" apoyo={`Lo que ganaste${deQue} en los últimos 12 meses. Toca un mes para ver sus cierres.`} className="u-resultados-por-mes" id="meses" dataPatty="resultados-meses">
      {monedas.length ? (
        <>
          <GraficaMeses meses={todos ? meses.map((m) => ({ ...m, elegido: false })) : meses} monedas={monedas} />
          <Conclusion>{fraseMeses(r.meses)}</Conclusion>
          <details className="u-resultados-exacta">
            <summary className="u-resultados-exacta-titulo">Ver la tabla mes a mes, con centavos</summary>
            <TablaMeses meses={meses} monedas={monedas} total={total} />
          </details>
        </>
      ) : (
        <Vacio Icono={IconoResumen} titulo="Sin comisiones en los últimos 12 meses">
          Al cerrar una venta, anota tu comisión en la ficha del cliente y aquí sale su mes.
        </Vacio>
      )}
    </Tarjeta>
  );
}

function TablaMeses({ meses, monedas, total }: { meses: MesDibujado[]; monedas: Moneda[]; total: Record<Moneda, number> }) {
  return (
    <table className="u-resultados-tabla">
      <caption className="u-oculto">Comisiones mes a mes</caption>
      <thead>
        <tr>
          <th scope="col" className="u-resultados-tabla-titulo">
            Mes
          </th>
          {monedas.map((k) => (
            <th key={k} scope="col" className="u-resultados-tabla-titulo" data-lado="derecha">
              {mayuscula(NOMBRE_MONEDA[k])}
            </th>
          ))}
          <th scope="col" className="u-resultados-tabla-titulo" data-lado="derecha">
            Cierres
          </th>
        </tr>
      </thead>
      <tbody>
        {/* De lo más nuevo a lo más viejo, como la lista de cierres. */}
        {meses.toReversed().map((m) => (
          <tr key={m.clave}>
            <th scope="row" className="u-resultados-tabla-celda">
              <span className="u-solo-pc">{m.nombre}</span>
              <span className="u-solo-tel">
                {mayuscula(m.corto)} {m.clave.slice(0, 4)}
              </span>
              {m.enCurso && <span className="u-suave"> En curso</span>}
            </th>
            {monedas.map((k) => (
              <td key={k} className="u-resultados-tabla-celda" data-lado="derecha">
                {m.ganado[k] > 0 ? montoContable(m.ganado[k], k) : <span className="u-suave">—</span>}
              </td>
            ))}
            <td className="u-resultados-tabla-celda" data-lado="derecha">
              {m.cierres || <span className="u-suave">—</span>}
            </td>
          </tr>
        ))}
      </tbody>
      <tfoot>
        <tr>
          <th scope="row" className="u-resultados-tabla-celda" data-total="si">
            Los 12 meses
          </th>
          {monedas.map((k) => (
            <td key={k} className="u-resultados-tabla-celda" data-lado="derecha" data-total="si">
              {montoContable(total[k], k)}
            </td>
          ))}
          <td className="u-resultados-tabla-celda" data-lado="derecha" data-total="si">
            {meses.reduce((n, m) => n + m.cierres, 0)}
          </td>
        </tr>
      </tfoot>
    </table>
  );
}

// --- Tus cierres --------------------------------------------------------------------------------------------------

const COLUMNAS: ColumnaTabla[] = [
  { clave: "cliente", titulo: "Cliente y casa", orden: "asc", ancho: "25%" },
  { clave: "comision", titulo: "Tu comisión", lado: "derecha", orden: "desc", tel: "arriba" },
  { clave: "fecha", titulo: "Cerró", orden: "desc" },
  { clave: "lista", titulo: "Pedía", lado: "derecha", orden: "desc", tel: "no" },
  { clave: "precio", titulo: "Precio final", lado: "derecha", orden: "desc" },
  { clave: "dias", titulo: "Tardó", lado: "derecha", orden: "asc", tel: "no" },
  { clave: "origen", titulo: "De dónde vino", orden: "asc", tel: "no" },
];

/** Dos renglones en una celda: lo que se busca y, debajo, lo que lo explica. */
function Doble({ children, abajo }: { children: ReactNode; abajo?: ReactNode }) {
  return (
    <span className="u-resultados-doble">
      <span className="u-resultados-doble-arriba">{children}</span>
      {abajo && <span className="u-resultados-doble-abajo">{abajo}</span>}
    </span>
  );
}

/** Al ordenar por monto, los dólares quedan juntos y los colones juntos. */
const paraOrdenar = (n: number | null, moneda: Moneda) => (n === null ? null : n + (moneda === "USD" ? 1e12 : 0));

function fila(f: FilaCierre, ahora: Date, zona: string): FilaTabla {
  const { cliente: c, casa, moneda, operacion } = f;
  const nombre = nombreDe(c);
  const origen = nombreOrigen(c);
  const alMes = operacion === "alquiler" ? " al mes" : "";
  const monto = (n: number | null, falta: string) => (n === null ? <span className="u-suave">{falta}</span> : <span className="u-num">{montoExacto(n, moneda) + alMes}</span>);
  // Directo a donde se corrige el cierre.
  const href = `/panel/clientes/${c.id}#juego`;
  return {
    id: c.id,
    href,
    texto: paraBuscar([nombre, c.telefono, casa?.titulo, casa?.codigo, casa?.zona, origen, operacion].filter(Boolean).join(" ")),
    orden: { cliente: nombre, comision: paraOrdenar(f.comision, moneda), fecha: Date.parse(f.fecha), lista: paraOrdenar(f.lista, moneda), precio: paraOrdenar(f.precio, moneda), dias: f.dias, origen },
    celdas: {
      cliente: <CeldaPrincipal href={href} titulo={nombre} detalle={casa?.titulo ?? "Sin casa anotada"} />,
      comision:
        f.comision === null ? (
          <Doble abajo="Tócala y anótala">
            <span className="u-resultados-falta">Falta la comisión</span>
          </Doble>
        ) : (
          <Doble abajo={f.comisionPct !== null && (operacion === "alquiler" ? `${porcentaje(f.comisionPct)} de un mes` : `${porcentaje(f.comisionPct)} del precio`)}>
            <strong className="u-num">{montoExacto(f.comision, moneda)}</strong>
          </Doble>
        ),
      fecha: <Doble abajo={operacion === "venta" ? "Venta" : "Alquiler"}>{diaCorto(f.fecha, ahora, zona)}</Doble>,
      lista: monto(f.lista, "No se sabe"),
      precio: <Doble abajo={contraLoQuePide(f.diferencia)}>{monto(f.precio, "Falta el precio")}</Doble>,
      dias: f.dias === null ? <span className="u-suave">No se sabe</span> : <span className="u-num">{cuantos(f.dias, "día", "días")}</span>,
      origen,
    },
  };
}

/** En el teléfono, los últimos tres; los demás, en su lista. */
const EN_TELEFONO = 3;

export function Cierres({ base: { r, ahora, zona, tipo } }: { base: Base }) {
  const { filas } = r.cierres;
  return (
    <Tarjeta
      titulo="Tus cierres"
      className="u-resultados-cierres"
      id="cierres"
      numero={filas.length || null}
      apoyo="Toca uno para abrir su ficha y corregirlo."
      sinRelleno
      pie={filas.length ? <PieCierres r={r} /> : undefined}
      dataPatty="resultados-cierres-lista"
    >
      {filas.length ? (
        <>
          <Tabla
            etiqueta="Tus cierres"
            columnas={COLUMNAS}
            filas={filas.map((f) => fila(f, ahora, zona))}
            unidad={["cierre", "cierres"]}
            buscar={filas.length > EN_TELEFONO ? "Buscar por cliente, casa o zona" : undefined}
            sinResultados="Ningún cierre de este periodo coincide."
            ordenInicial={{ clave: "fecha", direccion: "desc" }}
            prefijo="c_"
          />
          {filas.length > EN_TELEFONO && (
            <p className="u-solo-tel u-resultados-ver-todos">
              <BotonEnlace href={enlaceLista("cierres")} ancho="todo">
                Ver los {filas.length} cierres
              </BotonEnlace>
            </p>
          )}
        </>
      ) : (
        <Vacio
          Icono={IconoCheck}
          titulo={tipo === "alquileres" ? "Ningún alquiler cerrado en este periodo" : tipo === "ventas" ? "Ninguna venta cerrada en este periodo" : "Ningún cierre en este periodo"}
          accion={<OtroPeriodo r={r} tipo={tipo} />}
        >
          Cuando un cliente compre o alquile, márcalo como «Cerró» en su ficha y sale aquí.
        </Vacio>
      )}
    </Tarjeta>
  );
}

/** Si el periodo está vacío, lleva a uno que tenga algo. */
function OtroPeriodo({ r, tipo }: { r: Resultados; tipo: Base["tipo"] }) {
  const { periodo } = r.rango;
  if (periodo === "todo") return null;
  const esteAnio = r.meses.at(-1)!.clave.slice(0, 4);
  const hayEsteAnio = r.meses.some((m) => m.cierres > 0 && m.clave.startsWith(esteAnio));
  return hayEsteAnio && periodo !== "anio" ? (
    <BotonEnlace href={enlaceResultados("anio", tipo)}>Ver los de este año</BotonEnlace>
  ) : (
    <BotonEnlace href={enlaceResultados("todo", tipo)}>Ver todos</BotonEnlace>
  );
}

function PieCierres({ r }: { r: Resultados }) {
  const { filas } = r.cierres;
  return (
    <div className="u-resultados-pie-cierres">
      <table className="u-resultados-totales">
        <caption className="u-oculto">Totales por moneda</caption>
        <tbody>
          {totalesDeCierres(filas).map((t) => (
            <tr key={t.moneda}>
              <th scope="row" className="u-resultados-totales-moneda">
                En {NOMBRE_MONEDA[t.moneda]}
              </th>
              <td className="u-resultados-totales-dato">
                <strong>{montoExacto(t.comision, t.moneda)}</strong> en comisiones
              </td>
              <td className="u-resultados-totales-dato">
                {[
                  cuantos(t.cierres, "cierre", "cierres"),
                  t.vendido > 0 && `${montoExacto(t.vendido, t.moneda)} vendidos`,
                  t.rentas > 0 && `${montoExacto(t.rentas, t.moneda)} al mes en alquileres`,
                  t.sinComision > 0 && `${t.sinComision} sin comisión anotada`,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <Conclusion>{fraseCierres(filas)}</Conclusion>
      <p>La diferencia se saca con el precio que la casa tiene hoy: si lo cambiaste antes de cerrar, no es exacta.</p>
      <Enlace href="/panel/clientes?etapa=cerrado">Ver los que cerraron en Clientes</Enlace>
    </div>
  );
}
