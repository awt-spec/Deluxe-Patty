"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useDeferredValue, useEffect, useMemo, useState } from "react";
import { IconoAbajo, IconoArriba, IconoBuscar } from "../iconos";
import { coincide, comparar, miles } from "@/lib/panel/formato-panel";
import { EnlaceRapido } from "./enlace-rapido";
import { seguirEnLoNuevo } from "./ver-mas";

// Tabla del panel: se busca, se filtra y se ordena al instante en el navegador (las filas ya vienen todas del servidor) y lo
// elegido queda en la dirección, para volver con "Atrás" y encontrarla igual. En el teléfono cada fila es una tarjeta.

export interface ColumnaTabla {
  clave: string;
  titulo: string;
  lado?: "derecha";
  /** Se ordena tocando el título; "desc" si lo útil es ver primero lo mayor o lo más nuevo. */
  orden?: "asc" | "desc";
  ancho?: string;
  /**
   * En el teléfono cada fila es una tarjeta: "arriba" va al lado del nombre (el estado), "todo" ocupa el ancho completo,
   * "tercio" un tercio, "no" no se muestra; sin nada, media tarjeta.
   */
  tel?: "arriba" | "todo" | "tercio" | "no";
}

export interface FilaTabla {
  id: string;
  /** Pantalla que abre la fila entera. */
  href?: string;
  celdas: Record<string, React.ReactNode>;
  /** Con qué se ordena cada columna. */
  orden?: Record<string, string | number | null>;
  /** Con qué se busca, ya pasado por `paraBuscar`. */
  texto?: string;
  /** Qué valor tiene en cada filtro. */
  filtros?: Record<string, string | string[]>;
}

export interface FiltroTabla {
  clave: string;
  /** Lo que dice sin elegir nada: "Todas las zonas". */
  todos: string;
  opciones: { valor: string; nombre: string }[];
}

export interface PropsTabla {
  columnas: ColumnaTabla[];
  filas: FilaTabla[];
  filtros?: FiltroTabla[];
  /** Texto de la caja de búsqueda; sin él no hay caja. */
  buscar?: string;
  ordenInicial?: { clave: string; direccion: "asc" | "desc" };
  /** "26 clientes": singular y plural de lo que se cuenta. */
  unidad: [uno: string, varios: string];
  /** Qué mostrar si no hay ninguna fila que coincida. */
  sinResultados?: string;
  porPagina?: number;
  densa?: boolean;
  etiqueta: string;
  /** Letra delante de los parámetros de la dirección, si hay dos tablas en la misma pantalla. */
  prefijo?: string;
  dataPatty?: string;
  /** `data-patty` de la caja de búsqueda: la guía de la asistente escribe ahí. */
  buscarPatty?: string;
}

export function Tabla({
  columnas,
  filas,
  filtros = [],
  buscar,
  ordenInicial,
  unidad,
  sinResultados = "No hay nada con esa búsqueda.",
  porPagina = 50,
  densa = false,
  etiqueta,
  prefijo = "",
  dataPatty,
  buscarPatty,
}: PropsTabla) {
  const router = useRouter();
  const p = (k: string) => `${prefijo}${k}`;
  const [q, setQ] = useState("");
  const [puestos, setPuestos] = useState<Record<string, string>>({});
  const [orden, setOrden] = useState(ordenInicial ?? null);
  const consulta = useDeferredValue(q);
  /** Cuántas se ven va en la dirección: al volver de una ficha se sigue por donde se iba, y al buscar otra cosa se empieza de nuevo. */
  const hasta = Number(useSearchParams().get(p("hasta")));
  const cuantas = Number.isInteger(hasta) && hasta > porPagina ? hasta : porPagina;

  // Lo que traiga la dirección (al volver con "Atrás" o al abrir un enlace guardado).
  useEffect(() => {
    const u = new URLSearchParams(window.location.search);
    const iniciales: Record<string, string> = {};
    for (const f of filtros) {
      const v = u.get(p(f.clave));
      if (v && f.opciones.some((o) => o.valor === v)) iniciales[f.clave] = v;
    }
    const [clave, direccion] = (u.get(p("orden")) ?? "").split(":");
    // eslint-disable-next-line react-hooks/set-state-in-effect -- la dirección solo se lee en el navegador; leerla al dibujar rompería la hidratación.
    setQ(u.get(p("q")) ?? "");
    setPuestos(iniciales);
    if (clave && columnas.some((c) => c.clave === clave && c.orden)) setOrden({ clave, direccion: direccion === "asc" ? "asc" : "desc" });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- solo al abrir la pantalla: después manda lo que toca la persona.
  }, []);

  const anotar = (cambios: Record<string, string>) => {
    const u = new URL(window.location.href);
    for (const [k, v] of Object.entries(cambios)) {
      if (v) u.searchParams.set(p(k), v);
      else u.searchParams.delete(p(k));
    }
    // Con `null`, Next se entera de la dirección nueva; si no, al guardar algo vuelve a poner la de antes, sin los filtros.
    window.history.replaceState(null, "", u);
  };

  const visibles = useMemo(() => {
    const lista = filas.filter(
      (f) =>
        coincide(f.texto ?? "", consulta) &&
        Object.entries(puestos).every(([k, v]) => {
          const suyo = f.filtros?.[k];
          return !v || (Array.isArray(suyo) ? suyo.includes(v) : suyo === v);
        }),
    );
    if (!orden) return lista;
    return [...lista].sort((a, b) => comparar(a.orden?.[orden.clave], b.orden?.[orden.clave], orden.direccion));
  }, [filas, consulta, puestos, orden]);

  const hayFiltro = !!q || Object.values(puestos).some(Boolean);
  const limpiar = () => {
    setQ("");
    setPuestos({});
    anotar({ q: "", hasta: "", ...Object.fromEntries(filtros.map((f) => [f.clave, ""])) });
  };
  const ordenar = (c: ColumnaTabla) => {
    const igual = orden?.clave === c.clave;
    const direccion = igual ? (orden.direccion === "asc" ? "desc" : "asc") : (c.orden ?? "asc");
    setOrden({ clave: c.clave, direccion });
    anotar({ orden: `${c.clave}:${direccion}` });
  };

  const verMas = (e: React.MouseEvent<HTMLButtonElement>) => {
    seguirEnLoNuevo(e);
    anotar({ hasta: String(cuantas + porPagina) });
  };

  return (
    <div className="u-tabla-todo" data-patty={dataPatty}>
      {(buscar || filtros.length > 0) && (
        <div className="u-tabla-barra" role="search" aria-label={`Buscar en ${etiqueta.toLowerCase()}`}>
          {buscar && (
            <label className="u-tabla-buscar">
              <IconoBuscar tamano={17} />
              <span className="u-oculto">{buscar}</span>
              <input
                className="u-entrada"
                type="search"
                value={q}
                placeholder={buscar}
                autoComplete="off"
                data-patty={buscarPatty}
                onChange={(e) => {
                  setQ(e.target.value);
                  anotar({ q: e.target.value.trim(), hasta: "" });
                }}
              />
            </label>
          )}
          {filtros.map((f) => (
            <select
              key={f.clave}
              className="u-entrada u-tabla-filtro"
              aria-label={f.todos}
              data-puesto={puestos[f.clave] ? "si" : undefined}
              value={puestos[f.clave] ?? ""}
              onChange={(e) => {
                setPuestos((x) => ({ ...x, [f.clave]: e.target.value }));
                anotar({ [f.clave]: e.target.value, hasta: "" });
              }}
            >
              <option value="">{f.todos}</option>
              {f.opciones.map((o) => (
                <option key={o.valor} value={o.valor}>
                  {o.nombre}
                </option>
              ))}
            </select>
          ))}
          {hayFiltro && (
            <button type="button" className="u-enlace" onClick={limpiar}>
              Quitar filtros
            </button>
          )}
          <span className="u-tabla-cuantos" role="status">
            {hayFiltro ? `${miles(visibles.length)} de ${miles(filas.length)}` : miles(filas.length)} {filas.length === 1 ? unidad[0] : unidad[1]}
          </span>
        </div>
      )}
      {visibles.length === 0 ? (
        <div className="u-vacio">
          <p className="u-vacio-titulo">{sinResultados}</p>
          {hayFiltro && (
            <div className="u-vacio-accion">
              <button type="button" className="u-boton" onClick={limpiar}>
                Quitar filtros
              </button>
            </div>
          )}
        </div>
      ) : (
        <div className="u-tabla-caja">
          <table className="u-tabla" data-movil="tarjetas" data-densa={densa ? "si" : undefined}>
            <caption className="u-oculto">{etiqueta}</caption>
            <thead className="u-tabla-cabeza">
              <tr className="u-tabla-renglon">
                {columnas.map((c) => {
                  const suyo = orden?.clave === c.clave;
                  return (
                    <th
                      key={c.clave}
                      scope="col"
                      className="u-tabla-titulo"
                      data-lado={c.lado}
                      style={c.ancho ? { width: c.ancho } : undefined}
                      aria-sort={c.orden ? (suyo ? (orden.direccion === "asc" ? "ascending" : "descending") : "none") : undefined}
                    >
                      {c.orden ? (
                        <button type="button" className="u-tabla-orden" onClick={() => ordenar(c)}>
                          {c.titulo}
                          {suyo && orden.direccion === "asc" ? <IconoArriba tamano={13} /> : <IconoAbajo tamano={13} />}
                        </button>
                      ) : (
                        c.titulo
                      )}
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody className="u-tabla-cuerpo">
              {visibles.slice(0, cuantas).map((f) => (
                <tr
                  key={f.id}
                  className="u-tabla-fila"
                  data-enlace={f.href ? "si" : undefined}
                  onClick={(e) => {
                    // La fila entera lleva a su pantalla, salvo que se toque algo que ya hace lo suyo o se esté copiando texto.
                    if (!f.href || (e.target as HTMLElement).closest("a, button, input, select, label, summary") || window.getSelection()?.toString()) return;
                    if (e.metaKey || e.ctrlKey) window.open(f.href, "_blank", "noopener");
                    else router.push(f.href);
                  }}
                >
                  {columnas.map((c, i) => (
                    <td key={c.clave} className="u-tabla-celda" data-lado={c.lado} data-tel={c.tel} data-nombre={i > 0 ? c.titulo : undefined}>
                      {f.celdas[c.clave]}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {visibles.length > cuantas && (
        <div className="u-tabla-pie">
          <span className="u-tabla-van">
            Se ven {miles(cuantas)} de {miles(visibles.length)}
          </span>
          <button type="button" className="u-boton" data-tamano="chico" onClick={verMas}>
            Ver más
          </button>
        </div>
      )}
    </div>
  );
}

/** Primera celda de la fila: foto o ícono, nombre (el enlace de verdad, para el teclado) y una línea de detalle. */
export function CeldaPrincipal({ izquierda, titulo, detalle, href }: { izquierda?: React.ReactNode; titulo: string; detalle?: React.ReactNode; href: string }) {
  return (
    <span className="u-tabla-principal">
      {izquierda}
      <span className="u-fila-texto">
        <EnlaceRapido href={href} className="u-tabla-principal-enlace">
          <span className="u-corto">{titulo}</span>
        </EnlaceRapido>
        {detalle && <span className="u-fila-detalle">{detalle}</span>}
      </span>
    </span>
  );
}
