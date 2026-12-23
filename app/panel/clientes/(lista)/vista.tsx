"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useDeferredValue, useEffect, useLayoutEffect, useMemo, useOptimistic, useRef, useState } from "react";
import {
  contar,
  COOKIE_VISTA,
  direccionCon,
  esDelTipo,
  FALTAS,
  FILTROS,
  leerDireccion,
  ordenar,
  ORDENES,
  paraLlamar,
  pasaFiltro,
  porMoneda,
  totalesActivos,
  totalesCerrados,
  type Elegido,
  type FilaLista,
  type Orden,
  type Repetido,
  type Tipo,
  type Ver,
  type Vista,
} from "@/lib/crm/lista-clientes";
import { NOMBRE_ETAPA, type Etapa } from "@/lib/crm/perfil";
import { coincide } from "@/lib/panel/formato-panel";
import { IconoAgregar, IconoBuscar, IconoCerrar, IconoDesplegar, IconoDocumento, IconoMas, IconoPersonas, IconoResumen, IconoTelefono } from "../../iconos";
import { Hoja } from "../../ui/hoja";
import { Vacio } from "../../ui/piezas";
import { FormularioCliente, type Escrito } from "../nuevo/formulario";
import { Tablero } from "../tablero";
import { AccionesDeClientes } from "./acciones-cliente";
import { PorCompletar } from "./completar";
import { TablaClientes, type Cuales } from "./tabla";

// La pantalla de Clientes en el navegador: filtros, búsqueda, tabla o tablero y totales. Lo elegido vive en la dirección, así «Atrás»
// vuelve a lo mismo y un enlace guardado abre lo que decía.

/** Estas ya son columnas del tablero: pedir una sola es para verla en la tabla. */
const DE_UNA_ETAPA: Ver[] = ["negociando", "cerrados", "perdidos"];
const NADIE: Record<Ver, { titulo: string; texto?: string }> = {
  "": { titulo: "No tienes clientes activos", texto: "Los que cerraron o se perdieron están en sus filtros." },
  esperan: { titulo: "Nadie espera respuesta" },
  hoy: { titulo: "No tienes nada para hoy" },
  "sin-paso": { titulo: "Todos tienen su próximo paso" },
  enfrian: { titulo: "Nadie se está enfriando" },
  visita: { titulo: "Nadie tiene una visita por delante" },
  negociando: { titulo: "Nadie está negociando" },
  cerrados: { titulo: "Todavía no has anotado cierres", texto: "Cuando uno compre o alquile, muévelo a Cerró y anota en cuánto." },
  perdidos: { titulo: "No has perdido a nadie" },
  atencion: { titulo: "Hoy no hay a quién llamar" },
};

const cuantos = (n: number) => `${n} ${n === 1 ? "cliente" : "clientes"}`;

/** Lo que se escribe se ve al instante y llega a la dirección un momento después: Safari no deja cambiarla en cada letra. */
function useBusqueda(enDireccion: string, alEscribir: (q: string) => void) {
  const [caja, setCaja] = useState({ texto: enDireccion, vista: enDireccion, propia: enDireccion });
  // La dirección cambió: si fue por lo que se escribió aquí, la caja se queda como está; si no, dice lo que dice la dirección.
  if (caja.vista !== enDireccion) setCaja({ texto: enDireccion === caja.propia ? caja.texto : enDireccion, vista: enDireccion, propia: enDireccion });
  const espera = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(espera.current), []);
  const escribir = (texto: string) => {
    setCaja((c) => ({ ...c, texto }));
    window.clearTimeout(espera.current);
    espera.current = window.setTimeout(() => {
      setCaja((c) => ({ ...c, propia: texto.trim() }));
      alEscribir(texto.trim());
    }, 250);
  };
  return [caja.texto, escribir] as const;
}

const UN_RATO = 60_000;

/** Al volver a la pestaña después de un rato se lee de nuevo: mientras tanto la asistente pudo mover a alguien o le escribieron. */
function useAlVolver(filas: FilaLista[]) {
  const router = useRouter();
  const leidas = useRef(0);
  useEffect(() => {
    leidas.current = Date.now();
  }, [filas]);
  useEffect(() => {
    const mirar = () => {
      if (document.visibilityState !== "visible" || Date.now() - leidas.current < UN_RATO) return;
      leidas.current = Date.now();
      router.refresh();
    };
    document.addEventListener("visibilitychange", mirar);
    return () => document.removeEventListener("visibilitychange", mirar);
  }, [router]);
}

/**
 * Next sube al principio cuando contesta una acción si la dirección cambió aquí mismo, y cada filtro la cambia. Al llegar la lista nueva se
 * mira dónde estaba y, si la subió, se vuelve ahí antes de que se vea.
 */
function useSinSaltar(filas: FilaLista[]) {
  const vistas = useRef(filas);
  useLayoutEffect(() => {
    if (vistas.current === filas) return;
    vistas.current = filas;
    const lugar = window.scrollY;
    if (lugar === 0) return;
    requestAnimationFrame(() => {
      if (window.scrollY === 0) window.scrollTo({ top: lugar, behavior: "instant" });
    });
  }, [filas]);
}

function recordarVista(vista: Vista) {
  document.cookie = `${COOKIE_VISTA}=${vista}; path=/panel; max-age=31536000; samesite=lax`;
}

interface Props {
  filas: FilaLista[];
  repetidos: Repetido[];
  /** La que se usó la última vez. */
  guardada: Vista;
  /** AAAA-MM-DD */
  hoy: string;
}

export function ListaClientes({ filas, hoy, ...resto }: Props) {
  useAlVolver(filas);
  useSinSaltar(filas);
  // Al cambiarlo de etapa ya se ve en la nueva; cuando contesta el servidor, manda lo que haya guardado.
  const [vistas, mover] = useOptimistic(filas, (lista, m: { id: string; etapa: Etapa }) => lista.map((f) => (f.c.id === m.id ? { ...f, c: { ...f.c, etapa: m.etapa } } : f)));
  const alMover = useCallback((id: string, etapa: Etapa) => mover({ id, etapa }), [mover]);
  return (
    <AccionesDeClientes hoy={hoy} alMover={alMover}>
      <Contenido filas={vistas} {...resto} />
    </AccionesDeClientes>
  );
}

function Contenido({ filas, repetidos, guardada }: Omit<Props, "hoy">) {
  const params = useSearchParams();
  const e = useMemo(() => leerDireccion(params), [params]);
  const ir = useCallback((cambios: Partial<Elegido>) => window.history.replaceState(null, "", direccionCon(window.location.search, cambios)), []);
  /** Un enlace de verdad (se puede abrir aparte) que aquí no vuelve a pedir la página. */
  const enlace = (cambios: Partial<Elegido>, antes?: () => void) => ({
    href: direccionCon(params.toString(), cambios),
    onClick: (ev: React.MouseEvent) => {
      if (ev.metaKey || ev.ctrlKey || ev.shiftKey) return;
      ev.preventDefault();
      antes?.();
      ir(cambios);
    },
  });
  const [q, escribir] = useBusqueda(e.q, (escrito) => ir({ q: escrito }));
  const busca = useDeferredValue(q).trim();
  const [agregando, setAgregando] = useState<Escrito | null>(null);
  const cerrarAgregar = useCallback(() => setAgregando(null), []);

  const total = useMemo(() => contar(filas, ""), [filas]);
  const buscadas = useMemo(() => filas.filter((f) => esDelTipo(f, e.tipo) && coincide(f.texto, busca)), [filas, e.tipo, busca]);
  const n = useMemo(() => contar(buscadas, ""), [buscadas]);
  const elegidas = useMemo(() => ordenar(buscadas.filter((f) => pasaFiltro(f, { ver: e.ver, etapa: e.etapa, falta: e.falta, q: busca })), e.orden), [buscadas, e, busca]);
  // En el tablero, además, los que cerraron o se perdieron este mes. Con un filtro puesto («Para hoy») quedan solo los suyos.
  const enColumnas = useMemo(
    () => buscadas.filter((f) => (f.cierre ? !e.ver && f.cierre.esteMes : f.perdida ? !e.ver && f.perdida.esteMes : f.filtros.includes(e.ver))),
    [buscadas, e.ver],
  );
  const llamar = useMemo(() => paraLlamar(filas).length, [filas]);
  const clientes = useMemo(() => filas.map((f) => ({ id: f.c.id, nombre: f.nombre, telefono: f.c.telefono })), [filas]);

  const deUnaEtapa = DE_UNA_ETAPA.includes(e.ver) || !!e.etapa || !!e.falta;
  const enTablero = !deUnaEtapa && (e.vista ?? guardada) === "tablero";
  const puestos = [e.ver || e.etapa || e.falta, e.tipo, busca].filter(Boolean).length;
  const quitar = enlace({ ver: "", etapa: "", falta: "", tipo: "", q: "" }, () => escribir(""));
  const sinDecir = e.tipo ? filas.filter((f) => f.c.activo && !f.c.operacion).length : 0;
  const dondeLlamar: Ver = n.hoy ? "hoy" : n.enfrian ? "enfrian" : "";
  const agregar = {
    href: "/panel/clientes/nuevo",
    onClick: (ev: React.MouseEvent) => {
      if (ev.metaKey || ev.ctrlKey || ev.shiftKey) return;
      ev.preventDefault();
      setAgregando(loBuscado(busca));
    },
  };

  if (filas.length === 0) {
    return (
      <>
        <header className="u-cabecera">
          <h1 className="u-cabecera-titulo">Clientes</h1>
        </header>
        <section className="u-tarjeta">
          <Vacio
            Icono={IconoPersonas}
            titulo="Aquí van tus clientes"
            accion={
              <a className="u-boton" data-tipo="primario" data-patty="clientes-agregar" {...agregar}>
                <IconoAgregar tamano={18} />
                Agregar cliente
              </a>
            }
          >
            Quien te escriba por WhatsApp aparece solo. A quien te llame o te recomienden, agrégalo tú.
          </Vacio>
        </section>
        <HojaAgregar escrito={agregando} clientes={clientes} alCerrar={cerrarAgregar} />
      </>
    );
  }

  const tipos = <Tipos actual={e.tipo} enlace={enlace} />;
  return (
    <>
      <header className="u-cabecera u-clientes-cabecera">
        <div className="u-cabecera-fila u-clientes-arriba">
          <div className="u-cabecera-texto">
            <h1 className="u-cabecera-titulo">Clientes</h1>
            <p className="u-cabecera-apoyo u-solo-pc">
              {[
                `${total[""]} ${total[""] === 1 ? "activo" : "activos"}`,
                total.esperan > 0 && `${total.esperan} ${total.esperan === 1 ? "te espera" : "te esperan"}`,
                total["sin-paso"] > 0 && `${total["sin-paso"]} sin próximo paso`,
              ]
                .filter(Boolean)
                .join(" · ")}
            </p>
          </div>
          <Buscador valor={q} alEscribir={escribir} marcador="Buscar" className="u-solo-tel" />
          <div className="u-cabecera-acciones">
            {llamar >= 2 && (
              <Link href="/panel/clientes/llamadas" className="u-boton u-solo-pc" data-patty="clientes-llamar">
                <IconoTelefono tamano={17} />
                Llamar uno por uno
              </Link>
            )}
            <MasOpciones>
              <div className="u-clientes-mas-tel u-solo-tel">
                {tipos}
                <label className="u-campo">
                  <span className="u-campo-nombre">Ver primero</span>
                  <select className="u-entrada" value={e.orden} onChange={(ev) => ir({ orden: ev.target.value as Orden })}>
                    {ORDENES.map((o) => (
                      <option key={o.orden} value={o.orden}>
                        {o.nombre}
                      </option>
                    ))}
                  </select>
                </label>
                <span className="u-menu-raya" role="separator" />
              </div>
              <a href={`/panel/clientes/descargar${params.size ? `?${params}` : ""}`} className="u-menu-opcion" download>
                <IconoDocumento tamano={19} />
                <span className="u-menu-texto">
                  Descargar la lista
                  <small>{cuantos(elegidas.length)}, para abrir en Excel</small>
                </span>
              </a>
              <Link href="/panel/negocio" className="u-menu-opcion" data-patty="clientes-negocio">
                <IconoResumen tamano={19} />
                <span className="u-menu-texto">
                  Resultados
                  <small>Lo que has ganado y por qué se pierden</small>
                </span>
              </Link>
            </MasOpciones>
            <a className="u-boton u-clientes-agregar" data-tipo="primario" data-patty="clientes-agregar" {...agregar}>
              <IconoAgregar tamano={18} />
              <span className="u-clientes-agregar-texto">Agregar cliente</span>
            </a>
          </div>
        </div>
        <div className="u-clientes-barra u-solo-pc">
          <nav className="u-segmento" aria-label="Cómo verlos">
            {(["tabla", "tablero"] as const).map((v) => (
              <a
                key={v}
                className="u-segmento-opcion"
                aria-current={(v === "tablero") === enTablero ? "page" : undefined}
                {...enlace({ vista: v, ...(v === "tablero" && deUnaEtapa ? { ver: "" } : {}) }, () => recordarVista(v))}
              >
                {v === "tabla" ? "Tabla" : "Tablero"}
              </a>
            ))}
          </nav>
          {tipos}
          {/* Con uno solo basta su propia «x» o tocar Activos; esto es para cuando se juntan. */}
          {puestos > 1 && (
            <a className="u-enlace u-clientes-quitar" {...quitar}>
              Quitar filtros
            </a>
          )}
          <Buscador valor={q} alEscribir={escribir} marcador="Nombre, teléfono, zona o casa" />
        </div>
      </header>

      <div className="u-clientes-cuerpo" data-vista={enTablero ? "tablero" : "tabla"}>
        {/* `tiras.tsx` le pone hacia dónde hay más apenas carga, a veces antes que React: por eso no se avisa la diferencia. */}
        <div className="u-clientes-filtros tira-desliza" suppressHydrationWarning>
          {llamar >= 2 && (
            <Link href="/panel/clientes/llamadas" className="u-clientes-llamar u-solo-tel" data-patty="clientes-llamar">
              <IconoTelefono tamano={17} />
              Llamar a {llamar}
            </Link>
          )}
          <nav className="u-clientes-filtros-todos" aria-label="Filtros">
            {(e.etapa || e.falta || e.ver === "atencion") && (
              <a className="u-clientes-filtro" aria-current="page" {...enlace({ ver: "", etapa: "", falta: "" })}>
                {e.falta ? FALTAS.find((x) => x.falta === e.falta)!.nombre : e.etapa ? `En ${NOMBRE_ETAPA[e.etapa]}` : "Por llamar"}
                <span className="u-clientes-filtro-numero">{elegidas.length}</span>
                <IconoCerrar tamano={15} />
                <span className="u-oculto">Quitar este filtro</span>
              </a>
            )}
            {FILTROS.map((x) => {
              const puesto = !e.etapa && !e.falta && e.ver === x.ver;
              const hay = x.ver === "" && busca ? buscadas.length : n[x.ver];
              // Los que no tienen a nadie no estorban; en el tablero, los que ya son una columna tampoco.
              if (x.ver === "atencion" || (!puesto && !hay && x.ver !== "") || (enTablero && DE_UNA_ETAPA.includes(x.ver))) return null;
              return (
                <a
                  key={x.ver}
                  className="u-clientes-filtro"
                  aria-current={puesto ? "page" : undefined}
                  data-patty={llamar < 2 && x.ver === dondeLlamar ? "clientes-llamar" : undefined}
                  {...enlace({ ver: x.ver })}
                >
                  {/* Al buscar sin filtro se mira en todas las etapas. */}
                  {x.ver === "" && busca ? "Todos" : x.nombre}
                  <span className="u-clientes-filtro-numero">{hay}</span>
                </a>
              );
            })}
            {e.tipo && (
              <a className="u-clientes-filtro u-solo-tel" {...enlace({ tipo: "" })}>
                {e.tipo === "compras" ? "Compras" : "Alquileres"}
                <IconoCerrar tamano={15} />
                <span className="u-oculto">Quitar este filtro</span>
              </a>
            )}
          </nav>
          <span className="u-oculto" role="status">
            {cuantos(elegidas.length)}
          </span>
        </div>

        {enTablero && (
          <div className="u-solo-pc">
            <Tablero filas={enColumnas} cerrados={n.cerrados} perdidos={n.perdidos} enlace={enlace} />
          </div>
        )}
        <section className={["u-tarjeta u-clientes-lista", enTablero && "u-solo-tel"].filter(Boolean).join(" ")} aria-label="Lista de clientes">
          {elegidas.length > 0 ? (
            <>
              <TablaClientes filas={elegidas} cuales={cualesSon(e)} etiqueta="Clientes" />
              <Totales filas={elegidas} cuales={cualesSon(e)} />
            </>
          ) : (
            <Vacio
              Icono={busca ? IconoBuscar : IconoPersonas}
              titulo={busca ? `Nadie coincide con «${busca}»` : e.falta ? "Aquí ya no falta nada" : e.etapa ? `Nadie está en ${NOMBRE_ETAPA[e.etapa]}` : NADIE[e.ver].titulo}
              accion={
                puestos > 0 && (
                  <>
                    <a className="u-boton" {...quitar}>
                      Quitar filtros
                    </a>
                    {busca && (
                      <a className="u-boton" data-tipo="primario" {...agregar}>
                        Agregar cliente
                      </a>
                    )}
                  </>
                )
              }
            >
              {busca ? "Se busca por nombre, teléfono, correo, zona, casa y notas." : (!e.falta && !e.etapa && NADIE[e.ver].texto) || undefined}
            </Vacio>
          )}
        </section>
      </div>
      {sinDecir > 0 && (
        <p className="u-suave u-chico">
          {sinDecir === 1 ? "1 cliente activo no ha dicho si compra o alquila: está en Todos." : `${sinDecir} clientes activos no han dicho si compran o alquilan: están en Todos.`}
        </p>
      )}
      <PorCompletar filas={filas} repetidos={repetidos} enlace={enlace} />
      <HojaAgregar escrito={agregando} clientes={clientes} alCerrar={cerrarAgregar} />
    </>
  );
}

const cualesSon = (e: Elegido): Cuales => {
  if (e.falta) return e.falta === "comision" ? "cerrados" : e.falta === "motivo" ? "perdidos" : "activos";
  return e.ver === "cerrados" || e.ver === "perdidos" ? e.ver : "activos";
};

/** Lo que se buscó y no estaba pasa al formulario: un teléfono a su campo y un nombre al suyo. */
const loBuscado = (busca: string): Escrito => (!busca ? {} : /^[\d\s()+-]{8,}$/.test(busca) ? { telefono: busca } : /\d/.test(busca) ? {} : { nombre: busca });

type HacerEnlace = (cambios: Partial<Elegido>, antes?: () => void) => { href: string; onClick: (ev: React.MouseEvent) => void };

function Tipos({ actual, enlace }: { actual: Tipo; enlace: HacerEnlace }) {
  return (
    <nav className="u-segmento" aria-label="Compran o alquilan">
      {(["", "compras", "alquileres"] as const).map((t) => (
        <a key={t} className="u-segmento-opcion" aria-current={actual === t ? "page" : undefined} {...enlace({ tipo: t })}>
          {t === "" ? "Todos" : t === "compras" ? "Compras" : "Alquileres"}
        </a>
      ))}
    </nav>
  );
}

function Buscador({ valor, alEscribir, marcador, className }: { valor: string; alEscribir: (q: string) => void; marcador: string; className?: string }) {
  return (
    <form
      className={["u-clientes-buscar", className].filter(Boolean).join(" ")}
      role="search"
      onSubmit={(ev) => {
        ev.preventDefault();
        // En el teléfono, «Buscar» esconde el teclado para ver la lista.
        ev.currentTarget.querySelector("input")?.blur();
      }}
    >
      <IconoBuscar tamano={17} />
      <input
        type="search"
        className="u-entrada"
        value={valor}
        placeholder={marcador}
        aria-label="Buscar cliente"
        autoComplete="off"
        enterKeyHint="search"
        data-patty="clientes-buscar"
        onChange={(ev) => alEscribir(ev.target.value)}
      />
    </form>
  );
}

/** Con `<details>`: la guía de la asistente lo abre para señalar lo de adentro. */
function MasOpciones({ children }: { children: React.ReactNode }) {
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
  return (
    <details
      ref={ref}
      className="u-menu u-clientes-mas"
      onClick={(ev) => {
        // Al escoger algo se cierra, para que se vea la lista. Lo de elegir el orden se queda abierto.
        if (!ref.current || !(ev.target as HTMLElement).closest(".u-menu-opcion, .u-segmento-opcion")) return;
        ref.current.open = false;
        ref.current.querySelector("summary")?.focus();
      }}
    >
      <summary className="u-boton" aria-label="Más opciones">
        <span className="u-solo-pc">Más</span>
        <span className="u-solo-pc u-clientes-mas-flecha">
          <IconoDesplegar tamano={15} />
        </span>
        <span className="u-solo-tel u-clientes-mas-flecha">
          <IconoMas tamano={21} />
        </span>
      </summary>
      <div className="u-menu-caja">{children}</div>
    </details>
  );
}

/** Cuánto suma lo que se está viendo: cada moneda en su renglón y la renta de un mes aparte de las ventas. */
function Totales({ filas, cuales }: { filas: FilaLista[]; cuales: Cuales }) {
  if (cuales === "perdidos") return null;
  const cerrados = cuales === "cerrados";
  const t = cerrados ? totalesCerrados(filas) : totalesActivos(filas);
  const partes = [
    { nombre: cerrados ? "Vendiste" : "Ventas", montos: porMoneda(t.ventas) },
    { nombre: cerrados ? "Alquilaste, al mes" : "Alquileres, al mes", montos: porMoneda(t.rentas) },
    { nombre: cerrados ? "Ganaste" : "Tu comisión si cierran", montos: porMoneda(t.comision) },
  ].filter((p) => p.montos.length > 0);
  if (!partes.length) return null;
  return (
    <div className="u-clientes-totales">
      <dl className="u-clientes-totales-lista">
        {partes.map((p) => (
          <div key={p.nombre} className="u-clientes-total">
            <dt>{p.nombre}</dt>
            {p.montos.map((m) => (
              <dd key={m} className="u-num">
                {m}
              </dd>
            ))}
          </div>
        ))}
      </dl>
      {!cerrados && <p className="u-clientes-totales-nota">Cada casa se cuenta una sola vez. Lo que es solo su presupuesto no se suma.</p>}
    </div>
  );
}

function HojaAgregar({ escrito, clientes, alCerrar }: { escrito: Escrito | null; clientes: { id: string; nombre: string; telefono: string }[]; alCerrar: () => void }) {
  return (
    <Hoja abierta={!!escrito} alCerrar={alCerrar} titulo="Agregar cliente">
      <div className="u-clientes-hoja">
        <FormularioCliente clientes={clientes} escrito={escrito ?? {}} alCerrar={alCerrar} />
      </div>
    </Hoja>
  );
}
