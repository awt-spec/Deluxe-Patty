"use client";

import { useEffect, useId, useRef, useState } from "react";
import { leerCifra, NO_ENTENDI_MONTO, type Moneda } from "@/lib/crm/dinero";
import { cuantasCasas, CUARTOS, ORDENES_CASAS, precioElegido, tipoDe, type ElegidoCasas, type OrdenCasas } from "@/lib/crm/lista-casas";
import { miles, paraBuscar } from "@/lib/panel/formato-panel";
import { montoEscrito } from "@/lib/propiedades/datos-casa";
import { IconoDesplegar } from "../../iconos";
import { Hoja } from "../../ui/hoja";

// Los filtros de Mis casas: en la computadora, una barra encima de la lista; en el teléfono, los mismos en una hoja. Lo elegido va a la
// dirección apenas se toca, así que no hay botón de aplicar.

type Ir = (cambios: Partial<ElegidoCasas>) => void;
type Opcion = { valor: string; n: number };
/** Solo se ofrece lo que sirve para separar unas de otras. */
export interface OpcionesDeFiltro {
  operacion: boolean;
  zona: boolean;
  zonas: Opcion[];
  tipo: boolean;
  tipos: Opcion[];
  cuartos: boolean;
  /** Las que hay, primero la de más casas. */
  monedas: Moneda[];
}

/**
 * Lo que se escribe se ve al instante y llega a la dirección un momento después: Safari no deja cambiarla en cada letra. `aplicar`
 * contesta cómo quedó allá; si después la dirección dice otra cosa (se quitaron los filtros), la caja dice lo mismo.
 */
export function useEscrito(enDireccion: string, aplicar: (texto: string) => string, espera = 250) {
  const [caja, setCaja] = useState({ texto: enDireccion, vista: enDireccion, propia: enDireccion });
  if (caja.vista !== enDireccion) setCaja({ texto: enDireccion === caja.propia ? caja.texto : enDireccion, vista: enDireccion, propia: enDireccion });
  const reloj = useRef<number | undefined>(undefined);
  const falta = useRef<(() => void) | null>(null);
  useEffect(() => () => window.clearTimeout(reloj.current), []);
  const escribir = (texto: string) => {
    setCaja((c) => ({ ...c, texto }));
    window.clearTimeout(reloj.current);
    falta.current = () => {
      window.clearTimeout(reloj.current);
      falta.current = null;
      const propia = aplicar(texto.trim());
      setCaja((c) => ({ ...c, propia }));
    };
    reloj.current = window.setTimeout(falta.current, espera);
  };
  /** Sin esperar: quien escribe y abre una casa enseguida encuentra su búsqueda al volver con «Atrás». */
  const yaMismo = () => falta.current?.();
  return [caja.texto, escribir, yaMismo] as const;
}

/** Un botón que abre su cajita. Con `<details>`: la guía de la asistente lo abre para señalar lo de adentro. Se cierra al tocar fuera o con Escape. */
export function Desplegable({
  boton,
  etiqueta,
  children,
  className,
  claseBoton = "u-boton",
  puesto = false,
}: {
  boton: React.ReactNode;
  /** Qué es, si el botón solo no lo dice. */
  etiqueta?: string;
  children: React.ReactNode;
  className?: string;
  claseBoton?: string;
  puesto?: boolean;
}) {
  const ref = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const cerrar = (foco: boolean) => {
      const d = ref.current;
      if (!d?.open) return;
      d.open = false;
      if (foco) d.querySelector("summary")?.focus();
    };
    const fuera = (ev: PointerEvent) => !ref.current?.contains(ev.target as Node) && cerrar(false);
    const tecla = (ev: KeyboardEvent) => ev.key === "Escape" && cerrar(true);
    document.addEventListener("pointerdown", fuera);
    document.addEventListener("keydown", tecla);
    return () => {
      document.removeEventListener("pointerdown", fuera);
      document.removeEventListener("keydown", tecla);
    };
  }, []);
  /** Hacia dónde cae la cajita: si hacia la derecha se saldría de la pantalla, hacia el otro lado. */
  const acomodar = () => {
    const d = ref.current;
    const caja = d?.querySelector<HTMLElement>(".u-menu-caja");
    if (!d || !caja) return;
    const sale = d.getBoundingClientRect().left + (parseFloat(getComputedStyle(caja).width) || 0);
    d.dataset.lado = sale > document.documentElement.clientWidth - 8 ? "derecha" : "izquierda";
  };
  return (
    <details
      ref={ref}
      className={["u-menu", className].filter(Boolean).join(" ")}
      onToggle={acomodar}
      onClick={(ev) => {
        if ((ev.target as HTMLElement).closest(".u-menu-opcion") && ref.current) ref.current.open = false;
      }}
    >
      {/* Antes de abrirse, para que no salte; `onToggle` es para cuando la abre la guía. */}
      <summary className={claseBoton} aria-label={etiqueta} data-puesto={puesto ? "si" : undefined} onClick={acomodar}>
        {boton}
      </summary>
      <div className="u-menu-caja">{children}</div>
    </details>
  );
}

interface PropsFiltros {
  e: ElegidoCasas;
  ir: Ir;
  opciones: OpcionesDeFiltro;
}

/** En la barra de la computadora. */
export function FiltrosEnBarra({ e, ir, opciones }: PropsFiltros) {
  const precio = precioElegido(e);
  return (
    <>
      <Selectores e={e} ir={ir} opciones={opciones} enBarra />
      {opciones.monedas.length > 0 && (
        <Desplegable
          className="u-casas-precio"
          claseBoton="u-entrada u-tabla-filtro u-casas-precio-boton"
          etiqueta={precio ? `Precio: ${precio}` : undefined}
          puesto={!!precio}
          boton={
            <>
              <span className="u-corto">{precio ?? "Precio"}</span>
              <IconoDesplegar tamano={16} />
            </>
          }
        >
          <Precio e={e} ir={ir} monedas={opciones.monedas} />
        </Desplegable>
      )}
    </>
  );
}

/** Los mismos en el teléfono, con el orden: una hoja que se va aplicando sola. */
export function HojaFiltros({ abierta, alCerrar, cuantas, puestos, alQuitar, ...filtros }: PropsFiltros & { abierta: boolean; alCerrar: () => void; cuantas: number; puestos: number; alQuitar: () => void }) {
  const { e, ir, opciones } = filtros;
  return (
    <Hoja abierta={abierta} alCerrar={alCerrar} titulo="Filtrar">
      <div className="u-casas-hoja">
        <div className="u-casas-hoja-campos">
          <label className="u-campo">
            <span className="u-campo-nombre">Ver primero</span>
            <OrdenDeLasFichas valor={e.orden} ir={ir} />
          </label>
          <Selectores {...filtros} />
          {opciones.monedas.length > 0 && <Precio e={e} ir={ir} monedas={opciones.monedas} />}
        </div>
        <div className="u-casas-hoja-pie">
          <button type="button" className="u-boton" disabled={puestos === 0} onClick={alQuitar}>
            Quitar filtros
          </button>
          <button type="button" className="u-boton" data-tipo="primario" onClick={alCerrar}>
            {cuantas > 0 ? `Ver ${cuantasCasas(cuantas)}` : "Ninguna coincide"}
          </button>
        </div>
      </div>
    </Hoja>
  );
}

export function OrdenDeLasFichas({ valor, ir, className, ...select }: { valor: OrdenCasas; ir: Ir } & React.ComponentProps<"select">) {
  return (
    <select {...select} className={["u-entrada", className].filter(Boolean).join(" ")} value={valor} onChange={(ev) => ir({ orden: ev.target.value as OrdenCasas })}>
      {ORDENES_CASAS.map((o) => (
        <option key={o.orden} value={o.orden}>
          {o.nombre}
        </option>
      ))}
    </select>
  );
}

function Selectores({ e, ir, opciones, enBarra = false }: PropsFiltros & { enBarra?: boolean }) {
  const zona = conElegida(opciones.zonas, e.zona);
  const tipo = conElegida(opciones.tipos, e.tipo);
  return (
    <>
      {(opciones.operacion || e.operacion) && (
        <Elegir etiqueta="Venta o alquiler" todos="Venta y alquiler" enBarra={enBarra} valor={e.operacion} alElegir={(v) => ir({ operacion: v as ElegidoCasas["operacion"] })}>
          <option value="venta">En venta</option>
          <option value="alquiler">En alquiler</option>
        </Elegir>
      )}
      {(opciones.zona || e.zona) && (
        <Elegir etiqueta="Zona" className="u-casas-breve" todos={enBarra ? "Zona" : "Todas las zonas"} enBarra={enBarra} valor={zona.valor} alElegir={(v) => ir({ zona: v })}>
          {zona.lista.map((z) => (
            <option key={z.valor} value={z.valor}>{`${z.valor} (${z.n})`}</option>
          ))}
        </Elegir>
      )}
      {(opciones.tipo || e.tipo) && (
        <Elegir etiqueta="Tipo" className="u-casas-breve" todos={enBarra ? "Tipo" : "Todos los tipos"} enBarra={enBarra} valor={tipo.valor} alElegir={(v) => ir({ tipo: v })}>
          {tipo.lista.map((t) => (
            <option key={t.valor} value={t.valor}>{`${tipoDe(t.valor)} (${t.n})`}</option>
          ))}
        </Elegir>
      )}
      {(opciones.cuartos || e.cuartos !== null) && (
        <Elegir etiqueta="Cuartos" className="u-casas-cuartos" todos={enBarra ? "Cuartos" : "Los que sean"} enBarra={enBarra} valor={String(e.cuartos ?? "")} alElegir={(v) => ir({ cuartos: v ? Number(v) : null })}>
          {CUARTOS.map((n) => (
            <option key={n} value={n}>{`${n} ${n === "1" ? "cuarto" : "cuartos"} o más`}</option>
          ))}
        </Elegir>
      )}
    </>
  );
}

/** Lo elegido siempre se ve en la lista, aunque con los demás filtros ya no quede ninguna así. */
function conElegida(opciones: Opcion[], elegida: string): { lista: Opcion[]; valor: string } {
  const suya = opciones.find((o) => paraBuscar(o.valor) === paraBuscar(elegida));
  return { lista: elegida && !suya ? [...opciones, { valor: elegida, n: 0 }] : opciones, valor: suya?.valor ?? elegida };
}

function Elegir({
  etiqueta,
  todos,
  enBarra,
  valor,
  alElegir,
  className,
  children,
}: {
  etiqueta: string;
  todos: string;
  enBarra: boolean;
  valor: string;
  alElegir: (v: string) => void;
  className?: string;
  children: React.ReactNode;
}) {
  const lista = (
    <select
      className={["u-entrada", enBarra && "u-tabla-filtro", className].filter(Boolean).join(" ")}
      aria-label={enBarra ? etiqueta : undefined}
      data-puesto={valor ? "si" : undefined}
      value={valor}
      onChange={(ev) => alElegir(ev.target.value)}
    >
      <option value="">{todos}</option>
      {children}
    </select>
  );
  if (enBarra) return lista;
  return (
    <label className="u-campo">
      <span className="u-campo-nombre">{etiqueta}</span>
      {lista}
    </label>
  );
}

/** Desde y hasta, en una moneda: nunca se convierte. Se escribe como se dice («450 mil», «₡95 millones»). */
function Precio({ e, ir, monedas }: { e: ElegidoCasas; ir: Ir; monedas: Moneda[] }) {
  const hay = e.desde !== null || e.hasta !== null;
  // Sin un precio puesto la moneda no filtra nada, y no va en la dirección.
  const [elegida, setElegida] = useState<Moneda>(hay ? e.moneda : (monedas[0] ?? "USD"));
  const moneda = hay ? e.moneda : elegida;
  const poner = (campo: "desde" | "hasta") => (monto: number | null, dijo: Moneda | null) => {
    setElegida(dijo ?? moneda);
    ir({ [campo]: monto, ...(dijo || !hay ? { moneda: dijo ?? moneda } : {}) });
  };
  return (
    <fieldset className="u-casas-precio-campos">
      <legend className="u-campo-nombre">Precio</legend>
      {monedas.length > 1 && (
        <div className="u-segmento" role="group" aria-label="En qué moneda">
          {(["USD", "CRC"] as const).map((m) => (
            <button
              key={m}
              type="button"
              className="u-segmento-opcion"
              aria-pressed={moneda === m}
              onClick={() => {
                setElegida(m);
                if (hay) ir({ moneda: m });
              }}
            >
              {m === "USD" ? "Dólares" : "Colones"}
            </button>
          ))}
        </div>
      )}
      <div className="u-casas-precio-dos">
        <Monto etiqueta="Desde" valor={e.desde} moneda={moneda} alPoner={poner("desde")} />
        <Monto etiqueta="Hasta" valor={e.hasta} moneda={moneda} alPoner={poner("hasta")} />
      </div>
      {monedas.length > 1 && hay && <p className="u-suave u-chico">Solo salen las que están en {moneda === "USD" ? "dólares" : "colones"}.</p>}
    </fieldset>
  );
}

function Monto({ etiqueta, valor, moneda, alPoner }: { etiqueta: string; valor: number | null; moneda: Moneda; alPoner: (monto: number | null, dijo: Moneda | null) => void }) {
  const id = useId();
  const [mal, setMal] = useState(false);
  const puesto = valor === null ? "" : miles(valor);
  const [texto, escribir] = useEscrito(
    puesto,
    (t) => {
      const escrito = montoEscrito(t);
      const leido = leerCifra(escrito.cifra);
      setMal(leido === "invalido");
      if (leido === "invalido") return puesto;
      const monto = leido === null || leido < 1 ? null : Math.round(leido);
      alPoner(monto, escrito.moneda);
      return monto === null ? "" : miles(monto);
    },
    400,
  );
  const falla = mal && !!texto.trim();
  return (
    <label className="u-campo u-casas-precio-campo">
      <span className="u-campo-nombre">{etiqueta}</span>
      <span className="u-casas-precio-caja">
        <span className="u-casas-precio-moneda" aria-hidden>
          {moneda === "CRC" ? "₡" : "$"}
        </span>
        <input
          className="u-entrada u-num"
          inputMode="decimal"
          autoComplete="off"
          value={texto}
          aria-invalid={falla || undefined}
          aria-describedby={falla ? id : undefined}
          onChange={(ev) => escribir(ev.target.value)}
        />
      </span>
      {falla && (
        <span className="u-campo-error" id={id}>
          {NO_ENTENDI_MONTO}
        </span>
      )}
    </label>
  );
}
