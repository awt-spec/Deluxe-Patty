"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useCallback, useDeferredValue, useMemo, useState } from "react";
import type { Casa, TotalesCasas } from "@/lib/crm/casas";
import type { Moneda } from "@/lib/crm/dinero";
import {
  COOKIE_VISTA_CASAS,
  contarAtencion,
  cuantasCasas,
  direccionConCasas,
  enAtencion,
  enPestana,
  leerDireccionCasas,
  opcionesDe,
  ordenarCasasPor,
  pasaFiltros,
  pestanaDe,
  PESTANAS,
  POR_ATENDER,
  resumenCartera,
  SIN_FILTROS,
  sumarCasas,
  textoParaBuscar,
  type Atender,
  type ElegidoCasas,
  type Hoy,
  type Pendiente,
  type VerCasas,
  type VistaCasas,
} from "@/lib/crm/lista-casas";
import { porMoneda } from "@/lib/crm/lista-clientes";
import { coincide } from "@/lib/panel/formato-panel";
import { Aviso } from "../../aviso";
import { IconoAgregar, IconoAjustes, IconoBuscar, IconoCasa, IconoCerrar, IconoCheck, IconoDesplegar, IconoDocumento, IconoTablero } from "../../iconos";
import { Vacio } from "../../ui/piezas";
import { Preguntar } from "../../ui/preguntar";
import { PreguntaUbicacion } from "../pregunta-ubicacion";
import type { CasaPorUbicar } from "../ubicacion";
import { AccionesDeCasas } from "./acciones-casa";
import { Fichas } from "./fichas";
import { Desplegable, FiltrosEnBarra, HojaFiltros, OrdenDeLasFichas, useEscrito, type OpcionesDeFiltro } from "./filtros";
import { TablaCasas } from "./tabla";

// Mis casas en el navegador: lo que pide atención, las pestañas, los filtros y las casas en tabla o en fichas. Lo elegido vive en la
// dirección, así «Atrás» vuelve a lo mismo y un enlace guardado abre lo que decía.

const NUEVA = "/panel/propiedades/nueva";
const COMPARAR = "/panel/propiedades/comparar";

const NINGUNA: Record<VerCasas, { titulo: string; texto?: string }> = {
  oferta: { titulo: "No tienes casas en oferta", texto: "Agrega una nueva o vuelve a ofrecer una pausada." },
  cerradas: { titulo: "Todavía no has vendido ni alquilado ninguna", texto: "Cuando cierres una, toca los tres puntos y «Ya se vendió»: queda aquí con su precio final y tu comisión." },
  pausadas: { titulo: "No tienes casas pausadas", texto: "Pausa una cuando el dueño la retire un tiempo o esté en arreglos." },
  todas: { titulo: "No hay casas aquí" },
};

interface Props {
  casas: Casa[];
  totales: TotalesCasas;
  porUbicar: CasaPorUbicar[];
  /** La vista que se usó la última vez. */
  guardada: VistaCasas;
  hoy: Hoy;
  /** Cómo se llama la asistente. */
  nombre: string;
}

export function ListaCasas(props: Props) {
  return (
    <AccionesDeCasas casas={props.casas} zona={props.hoy.zona}>
      <Contenido {...props} />
    </AccionesDeCasas>
  );
}

type HacerEnlace = (cambios: Partial<ElegidoCasas>, antes?: () => void) => { href: string; onClick: (ev: React.MouseEvent) => void };

function Contenido({ casas, totales, porUbicar, guardada, hoy, nombre }: Props) {
  const params = useSearchParams();
  const e = useMemo(() => leerDireccionCasas(params), [params]);
  const ir = useCallback((cambios: Partial<ElegidoCasas>) => window.history.replaceState(null, "", direccionConCasas(window.location.search, cambios)), []);
  /** Un enlace de verdad (se puede abrir aparte) que aquí no vuelve a pedir la página. */
  const enlace: HacerEnlace = (cambios, antes) => ({
    href: direccionConCasas(params.toString(), cambios),
    onClick: (ev) => {
      if (ev.metaKey || ev.ctrlKey || ev.shiftKey) return;
      ev.preventDefault();
      antes?.();
      ir(cambios);
    },
  });
  const [q, escribir] = useEscrito(e.q, (escrito) => {
    ir({ q: escrito });
    return escrito;
  });
  const busca = useDeferredValue(q).trim();
  const [filtrando, setFiltrando] = useState(false);
  const cerrarFiltros = useCallback(() => setFiltrando(false), [setFiltrando]);

  const pestana = pestanaDe({ ...e, q: busca });
  const sinUbicar = useMemo(() => new Set(porUbicar.map((c) => c.id)), [porUbicar]);
  const pendientes = useMemo(() => contarAtencion(casas, sinUbicar), [casas, sinUbicar]);
  const textos = useMemo(() => new Map(casas.map((c) => [c.id, textoParaBuscar(c)])), [casas]);
  const buscadas = useMemo(() => casas.filter((c) => coincide(textos.get(c.id)!, busca)), [casas, textos, busca]);
  const filtradas = useMemo(() => buscadas.filter((c) => pasaFiltros(c, e)), [buscadas, e]);
  const aqui = useCallback((c: Casa) => (e.atender ? enAtencion(c, e.atender, sinUbicar) : enPestana(c, pestana)), [e.atender, sinUbicar, pestana]);
  const elegidas = useMemo(() => ordenarCasasPor(filtradas.filter(aqui), e.orden), [filtradas, aqui, e.orden]);
  const cuantasEn = (ver: VerCasas) => filtradas.filter((c) => enPestana(c, ver)).length;
  const opciones = useMemo(() => opcionesDeFiltro(casas, buscadas.filter(aqui), e), [casas, buscadas, aqui, e]);

  const enTabla = (e.vista ?? guardada) === "tabla";
  const puestos = [e.operacion, e.zona, e.tipo, e.desde ?? e.hasta, e.cuartos].filter(Boolean).length;
  const quitar = { ...SIN_FILTROS, ver: e.ver };
  const alQuitar = () => {
    escribir("");
    ir(quitar);
  };
  const porPreguntar = e.atender === "ubicacion" && porUbicar.length > 0 ? porUbicar[e.u % porUbicar.length]! : null;

  if (casas.length === 0) return <SinCasas params={params} />;

  /** Elegir qué atender quita lo demás: así se ven justo las que dice el número. Tocarlo otra vez lo suelta. */
  const atender = (id: Atender) => enlace(e.atender === id ? SIN_FILTROS : { ...SIN_FILTROS, atender: id }, () => escribir(""));
  /** El lugar que señala la asistente: la pregunta si está abierta y, si no, por dónde se llega. */
  const lugar = (id: Atender) => (id === "ubicacion" && !porPreguntar ? "pregunta-ubicacion" : undefined);
  const buscador = (marcador: string, className?: string) => <Buscador valor={q} alEscribir={escribir} marcador={marcador} className={className} />;
  const descargar = `/panel/propiedades/descargar${params.size ? `?${params}` : ""}`;

  return (
    <>
      <header className="u-cabecera u-casas-cabecera">
        <div className="u-cabecera-fila u-casas-arriba">
          <div className="u-cabecera-texto">
            <h1 className="u-cabecera-titulo">Mis casas</h1>
            <p className="u-cabecera-apoyo u-solo-pc">{resumenDe(casas, totales)}</p>
          </div>
          {buscador("Buscar", "u-solo-tel")}
          <div className="u-cabecera-acciones">
            <button type="button" className="u-boton u-casas-filtrar u-solo-tel" aria-haspopup="dialog" data-puesto={puestos || e.orden ? "si" : undefined} onClick={() => setFiltrando(true)}>
              <IconoAjustes tamano={20} />
              <span className="u-oculto">Filtrar</span>
              {puestos > 0 && <span className="u-casas-filtrar-numero">{puestos}</span>}
            </button>
            <Desplegable
              className="u-casas-mas u-solo-pc"
              boton={
                <>
                  Más
                  <IconoDesplegar tamano={15} />
                </>
              }
              etiqueta="Más opciones"
            >
              {/* Sin `download`: si no se puede armar, la respuesta dice por qué. */}
              <a href={descargar} className="u-menu-opcion">
                <IconoDocumento tamano={19} />
                <span className="u-menu-texto">
                  Descargar la lista
                  <small>{cuantasCasas(elegidas.length)}, para abrir en Excel</small>
                </span>
              </a>
              <Link href={COMPARAR} className="u-menu-opcion" data-patty="casas-comparar">
                <IconoTablero tamano={19} />
                <span className="u-menu-texto">
                  Comparar casas
                  <small>De 2 a 4, lado a lado</small>
                </span>
              </Link>
            </Desplegable>
            <Link href={NUEVA} className="u-boton u-casas-agregar" data-tipo="primario" data-patty="casas-agregar">
              <IconoAgregar tamano={18} />
              <span className="u-casas-agregar-texto">Agregar casa</span>
            </Link>
          </div>
        </div>
      </header>
      <Llegada enDireccion={params.get("aviso")} />

      {pendientes.length > 0 && (
        <nav className="u-casas-atender u-solo-pc" aria-label="Por atender">
          {pendientes.map((p) => (
            <a key={p.id} className="u-casas-atender-una" data-tono={tonoDe(p, casas)} aria-current={e.atender === p.id ? "true" : undefined} data-patty={lugar(p.id)} {...atender(p.id)}>
              <span className="u-casas-atender-numero">{p.n}</span>
              <span className="u-casas-atender-texto">
                {p.nombre}
                <small>{p.pista}</small>
              </span>
              {e.atender === p.id && (
                <span className="u-casas-atender-quitar">
                  <IconoCerrar tamano={16} />
                  <span className="u-oculto">Dejar de ver solo estas</span>
                </span>
              )}
            </a>
          ))}
        </nav>
      )}
      <Tira pestana={pestana} atendiendo={e.atender} pendientes={pendientes} cuantasEn={cuantasEn} enlace={enlace} atender={atender} lugar={lugar} />

      {porPreguntar && (
        <PreguntaUbicacion
          key={porPreguntar.id}
          casa={porPreguntar}
          nombre={nombre}
          volverA="lista"
          resto={porUbicar.length - 1}
          siguiente={enlace({ u: (e.u + 1) % porUbicar.length })}
        />
      )}

      <div className="u-casas-cuerpo" data-vista={enTabla ? "tabla" : "fichas"}>
        <div className="u-casas-cabeza u-solo-pc">
          <nav className="u-casas-pestanas" aria-label="Qué casas ver">
            {PESTANAS.map(({ ver, nombre: dice }) => (
              <a key={ver} className="u-pestana" aria-current={!e.atender && pestana === ver ? "page" : undefined} {...enlace({ ver })}>
                {dice}
                <span className="u-casas-pestana-numero">{cuantasEn(ver)}</span>
              </a>
            ))}
          </nav>
          <div className="u-casas-como">
            {/* La tabla se ordena tocando sus títulos. */}
            {!enTabla && <OrdenDeLasFichas className="u-casas-orden" aria-label="Ver primero" valor={e.orden} ir={ir} />}
            <nav className="u-segmento" aria-label="Cómo verlas">
              {(["fichas", "tabla"] as const).map((v) => (
                <a key={v} className="u-segmento-opcion" aria-current={(v === "tabla") === enTabla ? "page" : undefined} {...enlace({ vista: v }, () => recordarVista(v))}>
                  {v === "tabla" ? "Tabla" : "Fichas"}
                </a>
              ))}
            </nav>
          </div>
        </div>
        <div className="u-casas-filtros u-solo-pc">
          {buscador("Título, código, zona o cliente")}
          <FiltrosEnBarra e={e} ir={ir} opciones={opciones} />
          {(puestos > 0 || busca) && (
            <button type="button" className="u-enlace" onClick={alQuitar}>
              Quitar filtros
            </button>
          )}
        </div>
        <span className="u-oculto" role="status">
          {cuantasCasas(elegidas.length)}
        </span>
        <section className="u-casas-lista" aria-label="Lista de casas">
          {elegidas.length > 0 ? (
            <>
              {enTabla && (
                <div className="u-solo-pc">
                  <TablaCasas casas={elegidas} cuales={pestana} atendiendo={e.atender} hoy={hoy} />
                </div>
              )}
              <Fichas key={`${pestana} ${e.atender}`} casas={elegidas} hoy={hoy} atendiendo={e.atender} className={enTabla ? "u-solo-tel" : undefined} />
              <Totales casas={elegidas} cuales={pestana} />
            </>
          ) : (
            <Ninguna busca={busca} atendiendo={e.atender} pestana={pestana} filtrada={puestos > 0 || !!busca} alQuitar={alQuitar} enlace={enlace} />
          )}
        </section>
      </div>

      <div className="u-casas-pie u-solo-tel">
        <Link href={COMPARAR} className="u-boton" data-patty="casas-comparar">
          <IconoTablero tamano={18} />
          Comparar
        </Link>
        <a href={descargar} className="u-boton">
          <IconoDocumento tamano={18} />
          Descargar
        </a>
      </div>
      <div className="u-casas-preguntar">
        <Preguntar pregunta="¿Qué casa le ofrezco a quién?" />
      </div>
      <HojaFiltros abierta={filtrando} alCerrar={cerrarFiltros} e={e} ir={ir} opciones={opciones} cuantas={elegidas.length} puestos={puestos} alQuitar={alQuitar} />
    </>
  );
}

function recordarVista(vista: VistaCasas) {
  document.cookie = `${COOKIE_VISTA_CASAS}=${vista}; path=/panel; max-age=31536000; samesite=lax`;
}

const resumenDe = (casas: Casa[], totales: TotalesCasas) => resumenCartera(totales, casas.filter((c) => c.enOferta && c.operacion === "alquiler").length);

/** Con cada filtro se ofrece lo que hay con los demás puestos. Cuáles hay no depende de lo elegido: así la barra no cambia de lugar. */
function opcionesDeFiltro(casas: Casa[], aqui: Casa[], e: ElegidoCasas): OpcionesDeFiltro {
  const con = (cambio: Partial<ElegidoCasas>) => aqui.filter((c) => pasaFiltros(c, { ...e, ...cambio }));
  const enMoneda = (m: Moneda) => casas.filter((c) => c.precio !== null && c.moneda === m).length;
  const varias = (dato: (c: Casa) => string | null) => opcionesDe(casas, dato).length > 1;
  return {
    operacion: new Set(casas.map((c) => c.operacion)).size > 1,
    zona: varias((c) => c.zona),
    zonas: opcionesDe(con({ zona: "" }), (c) => c.zona),
    tipo: varias((c) => c.tipo),
    tipos: opcionesDe(con({ tipo: "" }), (c) => c.tipo),
    cuartos: casas.some((c) => (c.habitaciones ?? 0) > 0),
    monedas: (["USD", "CRC"] as const).filter((m) => enMoneda(m) > 0).sort((a, b) => enMoneda(b) - enMoneda(a)),
  };
}

/** Una oferta es una buena noticia; un anuncio vencido, algo que ya se pasó. Lo demás espera sin gritar. */
const tonoDe = (p: Pendiente, casas: Casa[]) => (p.id === "oferta" ? "verde" : p.id === "anuncio" && casas.some((c) => c.estado === "activa" && c.anuncio.situacion === "vencido") ? "rojo" : undefined);

/** Lo que contó otra pantalla al volver aquí («Listo, quedó pausada»). La dirección lo suelta apenas se muestra; aquí se queda a la vista. */
function Llegada({ enDireccion }: { enDireccion: string | null }) {
  const [aviso, setAviso] = useState(enDireccion);
  if (enDireccion && enDireccion !== aviso) setAviso(enDireccion);
  return <Aviso key={aviso} texto={aviso ?? undefined} />;
}

/** En el teléfono, las pestañas y lo que pide atención van en una sola tira que se desliza. */
function Tira({
  pestana,
  atendiendo,
  pendientes,
  cuantasEn,
  enlace,
  atender,
  lugar,
}: {
  pestana: VerCasas;
  atendiendo: Atender | "";
  pendientes: Pendiente[];
  cuantasEn: (ver: VerCasas) => number;
  enlace: HacerEnlace;
  atender: (id: Atender) => ReturnType<HacerEnlace>;
  lugar: (id: Atender) => string | undefined;
}) {
  const unaPestana = ({ ver, nombre }: (typeof PESTANAS)[number]) => (
    <a key={ver} className="u-casas-chip" aria-current={!atendiendo && pestana === ver ? "page" : undefined} {...enlace({ ver })}>
      {nombre}
      <span className="u-casas-chip-numero">{cuantasEn(ver)}</span>
    </a>
  );
  const [enOferta, ...otras] = PESTANAS;
  return (
    // `tiras.tsx` le pone hacia dónde hay más apenas carga, a veces antes que React: por eso no se avisa la diferencia.
    <nav className="u-casas-tira tira-desliza u-solo-tel" aria-label="Qué casas ver" suppressHydrationWarning>
      {unaPestana(enOferta)}
      {pendientes.map((p) => (
        <a key={p.id} className="u-casas-chip" data-atender="si" aria-current={atendiendo === p.id ? "page" : undefined} data-patty={lugar(p.id)} {...atender(p.id)}>
          {p.nombre}
          <span className="u-casas-chip-numero">{p.n}</span>
          {atendiendo === p.id && (
            <>
              <IconoCerrar tamano={15} />
              <span className="u-oculto">Dejar de ver solo estas</span>
            </>
          )}
        </a>
      ))}
      {otras.map(unaPestana)}
    </nav>
  );
}

function Buscador({ valor, alEscribir, marcador, className }: { valor: string; alEscribir: (q: string) => void; marcador: string; className?: string }) {
  return (
    <form
      className={["u-casas-buscar", className].filter(Boolean).join(" ")}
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
        aria-label="Buscar casa"
        autoComplete="off"
        enterKeyHint="search"
        data-patty="casas-buscar"
        onChange={(ev) => alEscribir(ev.target.value)}
      />
    </form>
  );
}

/** Cuánto suma lo que se está viendo: cada moneda en su renglón y la renta de un mes aparte de las ventas. */
function Totales({ casas, cuales }: { casas: Casa[]; cuales: VerCasas }) {
  if (cuales === "pausadas" || cuales === "todas") return null;
  const cerradas = cuales === "cerradas";
  const t = sumarCasas(casas, cerradas);
  const partes = [
    { nombre: cerradas ? "Vendiste" : "En venta", montos: porMoneda(t.ventas) },
    { nombre: cerradas ? "Alquilaste, al mes" : "En alquiler, al mes", montos: porMoneda(t.rentas) },
    { nombre: cerradas ? "Ganaste" : "Tu comisión si cierran a ese precio", montos: porMoneda(t.comision) },
  ].filter((p) => p.montos.length > 0);
  if (!partes.length) return null;
  return (
    <dl className="u-casas-totales">
      {partes.map((p) => (
        <div key={p.nombre} className="u-casas-total">
          <dt>{p.nombre}</dt>
          {p.montos.map((m) => (
            <dd key={m} className="u-num">
              {m}
            </dd>
          ))}
        </div>
      ))}
    </dl>
  );
}

function Ninguna({ busca, atendiendo, pestana, filtrada, alQuitar, enlace }: { busca: string; atendiendo: Atender | ""; pestana: VerCasas; filtrada: boolean; alQuitar: () => void; enlace: HacerEnlace }) {
  if (filtrada)
    return (
      <Vacio
        Icono={busca ? IconoBuscar : IconoCasa}
        titulo={busca ? `Ninguna casa coincide con «${busca}»` : "Ninguna casa es así"}
        accion={
          <button type="button" className="u-boton" onClick={alQuitar}>
            Quitar filtros
          </button>
        }
      >
        {busca ? "Se busca por título, código, zona, tipo y por los clientes que están con cada casa." : "Prueba con menos filtros."}
      </Vacio>
    );
  if (atendiendo)
    return (
      <Vacio
        Icono={IconoCheck}
        titulo={`${POR_ATENDER.find((g) => g.id === atendiendo)!.nombre}: ya no queda ninguna`}
        accion={
          <a className="u-boton" {...enlace({ ver: "" })}>
            Ver las que están en oferta
          </a>
        }
      />
    );
  const { titulo, texto } = NINGUNA[pestana];
  return (
    <Vacio
      Icono={IconoCasa}
      titulo={titulo}
      accion={
        pestana === "oferta" ? (
          <Link href={NUEVA} className="u-boton" data-tipo="primario">
            Agregar casa
          </Link>
        ) : (
          <a className="u-boton" {...enlace({ ver: "" })}>
            Ver las que están en oferta
          </a>
        )
      }
    >
      {texto}
    </Vacio>
  );
}

function SinCasas({ params }: { params: { get(clave: string): string | null } }) {
  return (
    <>
      <header className="u-cabecera">
        <h1 className="u-cabecera-titulo">Mis casas</h1>
      </header>
      <Llegada enDireccion={params.get("aviso")} />
      <section className="u-tarjeta">
        <Vacio
          Icono={IconoCasa}
          titulo="Aquí van las casas que vendes o alquilas"
          accion={
            <Link href={NUEVA} className="u-boton" data-tipo="primario" data-patty="casas-agregar">
              <IconoAgregar tamano={18} />
              Agregar mi primera casa
            </Link>
          }
        >
          Cuéntala con tus palabras, o pega el texto que ya tienes, y la ficha se arma sola.
        </Vacio>
      </section>
    </>
  );
}
