"use client";

import { useEffect, useRef, useState } from "react";
import { telefonoBonito } from "@/lib/crm/perfil";
import { ETAPAS_DUENO, esEtapaDueno, medidorConfianza, nombreEtapa, type PasoEmbudo } from "@/lib/panel/duenos";
import { DIAS_SIN_MOVIMIENTO, dudaDeDueno, enLaLista, medidasDueno, nombreLista, ordenDeLista, paraFiltrar, porMetro, precioDueno, queSigue, quieto, type DuenoVista, type ListaDuenos } from "@/lib/panel/duenos-lista";
import { miles, paraBuscar } from "@/lib/panel/formato-panel";
import { IconoAgenda, IconoAjustes, IconoBuscar, IconoCasa, IconoCerrar, IconoChats, IconoDesplegar, IconoEnviar, IconoLlave, IconoTablero } from "../iconos";
import { useMedia } from "../redes/navegador";
import { Menu } from "../ui/menu";
import { Segmento, Tarjeta, Vacio, type Icono } from "../ui/piezas";
import { Tabla, type FilaTabla, type FiltroTabla } from "../ui/tabla";
import { useDuenos } from "./contexto";
import { FotoDueno } from "./fotos";
import { BotonDueno, ChipConfianza, ChipDueno, DesdeCuando, MenuDueno, Razones, tituloDe } from "./piezas";
import { Tablero } from "./tablero";

// La lista de dueños: en qué etapa están, con su tabla (se busca, se filtra y se ordena) o en tablero. Tocar una fila abre su ficha.

/** Qué decir cuando en esa parte no hay nadie. */
const VACIA: Record<ListaDuenos, { titulo: string; texto: string; Icono: Icono }> = {
  todos: { titulo: "Todavía no hay dueños", texto: "Cuando la extensión busque en Encuentra24, aquí aparecen las casas que venden sus dueños, con su precio y su zona. Les escribes tú, con un toque.", Icono: IconoBuscar },
  mes: { titulo: "Ninguno este mes", texto: "Los que encuentre la próxima búsqueda salen aquí.", Icono: IconoBuscar },
  abiertos: { titulo: "Nadie por ahora", texto: "Aquí van todos los dueños que todavía no firman contigo.", Icono: IconoBuscar },
  conversando: { titulo: "No conversas con nadie por ahora", texto: "Aquí van los dueños a los que ya les escribiste y todavía no firman.", Icono: IconoChats },
  firmadas: { titulo: "Ninguna todavía", texto: "Aquí van las casas que un dueño te dio para vender.", Icono: IconoCasa },
  cayeron: { titulo: "Ninguno se ha caído", texto: "Aquí quedan los que marcas con «No es para mí», por si cambias de idea.", Icono: IconoCerrar },
  descartado: { titulo: "No has descartado a nadie", texto: "Aquí quedan los que marcas con «No es para mí» o «Es corredor», y desde aquí los devuelves a la lista.", Icono: IconoCerrar },
  nuevo: { titulo: "No hay dueños nuevos por escribirles", texto: "La próxima búsqueda trae más.", Icono: IconoBuscar },
  contactado: { titulo: "No esperas respuesta de nadie", texto: "Cuando le escribas a un dueño, pasa aquí.", Icono: IconoEnviar },
  respondio: { titulo: "Nadie te ha contestado todavía", texto: "Aquí llegan los dueños que te respondieron.", Icono: IconoChats },
  visitada: { titulo: "No has visitado ninguna casa", texto: "Aquí van las que ya fuiste a ver.", Icono: IconoAgenda },
  captado: { titulo: "Nadie ha firmado todavía", texto: "Cuando un dueño firme contigo, sale aquí para pasar su casa a Mis casas.", Icono: IconoLlave },
  publicada: { titulo: "Ninguna publicada todavía", texto: "Aquí van las casas de dueños que ya están en Mis casas.", Icono: IconoCasa },
};

const SEGURIDAD = ["Muy probable", "Probable", "Hay dudas", "Poco probable", "Sin revisar"];

export function ListaDeDuenos({ embudo, lista, tablero, vuelta }: { embudo: PasoEmbudo[]; lista: ListaDuenos; tablero: boolean; vuelta: number }) {
  const { duenos, ahora, zona } = useDuenos();
  const telefono = useMedia("(max-width: 899px)");
  const [filtros, setFiltros] = useState(false);
  const enTablero = tablero && !telefono;
  const visibles = enLaLista(duenos, lista, ahora, zona);
  const vacia = VACIA[lista];
  return (
    <Tarjeta
      titulo="Dueños"
      id="duenos-lista"
      className="u-duenos-lista"
      sinRelleno
      accion={
        <span className="u-solo-pc">
          <Segmento
            etiqueta="Cómo verlos"
            actual={enTablero ? "tablero" : "tabla"}
            items={[
              { id: "tabla", nombre: "Tabla", href: "/panel/duenos" },
              { id: "tablero", nombre: "Tablero", href: "/panel/duenos?vista=tablero", Icono: IconoTablero },
            ]}
          />
        </span>
      }
    >
      {enTablero ? (
        <Tablero />
      ) : (
        <>
          <Etapas embudo={embudo} lista={lista} filtros={filtros} alFiltrar={visibles.length > 0 ? () => setFiltros((x) => !x) : undefined} />
          {!esEtapaDueno(lista) && lista !== "todos" && (
            <p className="u-duenos-viendo" role="status">
              <span>
                Viendo: <strong>{nombreLista(lista)}</strong>
              </span>
              <a href="/panel/duenos" className="u-enlace" data-etapa="">
                Ver todos
              </a>
            </p>
          )}
          {visibles.length === 0 ? (
            <Vacio Icono={vacia.Icono} titulo={vacia.titulo}>
              {vacia.texto}
            </Vacio>
          ) : (
            <div className="u-duenos-tabla" data-filtros={filtros ? "si" : "no"}>
              {/* La tabla lee la dirección al empezar: con otra lista, o al volver con «Atrás», empieza otra vez. */}
              <TablaDuenos key={`${lista}-${vuelta}`} lista={lista} visibles={visibles} />
            </div>
          )}
        </>
      )}
    </Tarjeta>
  );
}

function TablaDuenos({ lista, visibles }: { lista: ListaDuenos; visibles: DuenoVista[] }) {
  const { duenos, ahora, zona } = useDuenos();
  // Se ordena con la fecha que cada uno tenía al abrir la lista: así, al moverlo de etapa, su renglón no salta a otra parte.
  const [alAbrir] = useState(() => new Map(visibles.map((d) => [d.id, d.estadoAt])));
  return (
    <Tabla
      etiqueta={`Dueños: ${nombreLista(lista)}`}
      unidad={["dueño", "dueños"]}
      buscar="Buscar casa, zona o dueño"
      sinResultados="No hay ningún dueño así."
      porPagina={25}
      filtros={filtrosPara(paraFiltrar(duenos, visibles))}
      ordenInicial={{ clave: "etapa", direccion: ordenDeLista(lista) }}
      columnas={COLUMNAS}
      filas={visibles.map((d) => fila(d, ahora, zona, alAbrir.get(d.id)))}
    />
  );
}

const COLUMNAS = [
  { clave: "casa", titulo: "Casa", orden: "asc" as const },
  { clave: "precio", titulo: "Precio", orden: "desc" as const, tel: "no" as const },
  { clave: "dueno", titulo: "Dueño", orden: "asc" as const, tel: "no" as const },
  { clave: "seguro", titulo: "¿Es el dueño?", orden: "desc" as const, tel: "no" as const },
  // Se ordena por la fecha: las etapas ya están arriba, cada una con su lista.
  { clave: "etapa", titulo: "Etapa y fecha", orden: "desc" as const, tel: "no" as const },
  { clave: "sigue", titulo: "Qué sigue", tel: "no" as const },
  { clave: "mas", titulo: "Más", lado: "derecha" as const, tel: "no" as const },
];

function filtrosPara(duenos: DuenoVista[]): FiltroTabla[] {
  const zonas = [...new Set(duenos.flatMap((d) => d.zonas))].sort((a, b) => a.localeCompare(b, "es"));
  const seguridad = new Set(duenos.map((d) => medidorConfianza(d.puntaje, d.esDueno).etiqueta));
  const dosMonedas = new Set(duenos.filter((d) => d.precio).map((d) => (d.moneda === "CRC" ? "CRC" : "USD"))).size > 1;
  const alquileres = duenos.some((d) => d.operacion === "alquiler");
  return [
    { clave: "zona", todos: "Zona", opciones: zonas.map((z) => ({ valor: z, nombre: z })) },
    { clave: "seguro", todos: "¿Es el dueño?", opciones: SEGURIDAD.filter((s) => seguridad.has(s)).map((s) => ({ valor: s, nombre: s })) },
    {
      clave: "tel",
      todos: "Teléfono",
      opciones: [
        { valor: "si", nombre: "Con teléfono" },
        { valor: "no", nombre: "Sin teléfono" },
      ],
    },
    { clave: "quieto", todos: "Movimiento", opciones: [{ valor: "si", nombre: `Sin movimiento hace ${DIAS_SIN_MOVIMIENTO} días o más` }] },
    ...(dosMonedas
      ? [
          {
            clave: "moneda",
            todos: "Moneda",
            opciones: [
              { valor: "USD", nombre: "En dólares" },
              { valor: "CRC", nombre: "En colones" },
            ],
          },
        ]
      : []),
    ...(alquileres
      ? [
          {
            clave: "operacion",
            todos: "Venta o alquiler",
            opciones: [
              { valor: "venta", nombre: "En venta" },
              { valor: "alquiler", nombre: "En alquiler" },
            ],
          },
        ]
      : []),
  ];
}

function fila(d: DuenoVista, ahora: number, zona: string, desde = d.estadoAt): FilaTabla {
  const m = medidorConfianza(d.puntaje, d.esDueno);
  const medidas = medidasDueno(d);
  const precio = precioDueno(d);
  const metro = porMetro(d);
  const duda = dudaDeDueno(d);
  return {
    id: d.id,
    href: `#dueno-${d.id}`,
    celdas: {
      casa: (
        <span className="u-tabla-principal">
          <FotoDueno fotos={d.fotos} />
          <span className="u-fila-texto">
            <a href={`#dueno-${d.id}`} className="u-tabla-principal-enlace" data-dueno={d.id}>
              <span className="u-duenos-titulo">{tituloDe(d)}</span>
            </a>
            <span className="u-fila-detalle u-solo-tel">
              <strong>{precio ?? "Sin precio"}</strong>
              {medidas && ` · ${medidas}`}
            </span>
            {(d.lugar || duda) && (
              <span className="u-fila-detalle u-duenos-zona">
                {d.lugar && <span className="u-corto">{d.lugar}</span>}
                {duda && (
                  <span className="u-solo-tel u-duenos-duda" data-tono={duda.tono}>
                    {d.lugar && "· "}
                    {duda.texto}
                  </span>
                )}
              </span>
            )}
            <span className="u-solo-tel u-duenos-tel">
              <ChipDueno d={d} />
              <DesdeCuando d={d} />
            </span>
          </span>
        </span>
      ),
      precio: (
        <span className="u-duenos-celda">
          {precio ? <strong className="u-num">{precio}</strong> : <span className="u-suave">Sin precio</span>}
          {metro && <span className="u-duenos-abajo">{metro}</span>}
          {medidas && <span className="u-duenos-abajo">{medidas}</span>}
        </span>
      ),
      dueno: (
        <span className="u-duenos-celda">
          {d.nombre?.trim() ? <span className="u-corto">{d.nombre.trim()}</span> : <span className="u-suave">Sin nombre</span>}
          <span className="u-duenos-abajo u-num">{d.telefono ? telefonoBonito(d.telefono) : "Sin teléfono"}</span>
        </span>
      ),
      seguro: (
        <Menu boton={<ChipConfianza d={d} />} etiqueta={`${m.etiqueta}: por qué creemos que es el dueño, ${tituloDe(d)}`} className="u-duenos-porque" lado="izquierda">
          <div className="u-duenos-porque-caja">
            <p className="u-duenos-porque-titulo">
              {m.etiqueta}
              {m.pct !== null && <span className="u-suave">{m.pct} de 100</span>}
            </p>
            <Razones d={d} />
          </div>
        </Menu>
      ),
      etapa: (
        <span className="u-duenos-celda">
          <ChipDueno d={d} />
          <DesdeCuando d={d} />
        </span>
      ),
      sigue: <BotonDueno d={d} accion={queSigue(d, ahora, zona).principal} chico corto="siempre" />,
      mas: <MenuDueno d={d} />,
    },
    orden: {
      casa: tituloDe(d),
      // Dólares y colones no se comparan: van en grupos aparte.
      precio: d.precio ? (d.moneda === "CRC" ? 0 : 1e13) + d.precio : null,
      dueno: d.nombre?.trim() || null,
      seguro: m.pct,
      etapa: desde,
    },
    texto: paraBuscar([d.titulo, d.lugar, ...d.zonas, d.nombre, d.telefono, d.telefono?.replace(/\D/g, ""), d.notas].filter(Boolean).join(" ")),
    filtros: {
      zona: d.zonas,
      seguro: m.etiqueta,
      tel: d.telefono ? "si" : "no",
      quieto: quieto(d, ahora, zona) === null ? "no" : "si",
      moneda: d.precio ? (d.moneda === "CRC" ? "CRC" : "USD") : "",
      operacion: d.operacion,
    },
  };
}

// --- Las seis etapas ------------------------------------------------------------------------------------------------

/** En la computadora, una tira con las seis y cuántos llegaron a cada una; en el teléfono, la que se mira y las demás al tocarla. */
function Etapas({ embudo, lista, filtros, alFiltrar }: { embudo: PasoEmbudo[]; lista: ListaDuenos; filtros: boolean; alFiltrar?: () => void }) {
  const { duenos, ahora, zona } = useDuenos();
  // No es un <Menu>: la guía de Patty abre lo plegado para señalar una etapa. Tocar fuera la cierra igual.
  const elegir = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const cerrar = (e: Event) => {
      const caja = elegir.current;
      if (!caja?.open || (e instanceof KeyboardEvent ? e.key !== "Escape" : caja.contains(e.target as Node))) return;
      caja.open = false;
      if (e instanceof KeyboardEvent) caja.querySelector("summary")?.focus();
    };
    document.addEventListener("pointerdown", cerrar);
    document.addEventListener("keydown", cerrar);
    return () => {
      document.removeEventListener("pointerdown", cerrar);
      document.removeEventListener("keydown", cerrar);
    };
  }, []);
  const cuantos = (l: ListaDuenos) => miles(enLaLista(duenos, l, ahora, zona).length);
  const todas = [{ clave: "todos" as const, nombre: "Todos" }, ...ETAPAS_DUENO.map((e) => ({ clave: e.clave, nombre: nombreEtapa(e.clave) }))];
  const llegaron = new Map(embudo.map((p) => [p.clave as string, p.llegaron]));
  const enlace = (e: (typeof todas)[number]) => ({
    href: e.clave === "todos" ? "/panel/duenos" : `/panel/duenos?etapa=${e.clave}`,
    "data-etapa": e.clave === "todos" ? "" : e.clave,
    "data-patty": e.clave === "todos" ? undefined : `duenos-etapa-${e.clave}`,
    "aria-current": lista === e.clave ? ("page" as const) : undefined,
  });
  return (
    <>
      <nav className="u-solo-pc u-duenos-tira" aria-label="Etapas">
        {todas.map((e) => (
          <a key={e.clave} {...enlace(e)} className="u-duenos-etapa">
            <span className="u-duenos-etapa-nombre">{e.nombre}</span>
            <strong className="u-duenos-etapa-numero">{cuantos(e.clave)}</strong>
            <span className="u-duenos-etapa-nota">{e.clave === "todos" ? "Sin descartados" : `Llegaron ${miles(llegaron.get(e.clave) ?? 0)}`}</span>
          </a>
        ))}
      </nav>
      <div className="u-solo-tel u-duenos-etapas-tel">
        <details className="u-duenos-elegir" key={lista} ref={elegir}>
          <summary className="u-boton">
            <span className="u-corto">{nombreLista(lista)}</span>
            <span className="u-numero-suelto">{cuantos(lista)}</span>
            <IconoDesplegar tamano={18} />
          </summary>
          <nav className="u-duenos-elegir-caja" aria-label="Etapas">
            {todas.map((e) => (
              <a key={e.clave} {...enlace(e)} className="u-menu-opcion">
                {e.nombre}
                <span className="u-numero-suelto">{cuantos(e.clave)}</span>
              </a>
            ))}
          </nav>
        </details>
        {alFiltrar && (
          <button type="button" className="u-boton" aria-expanded={filtros} onClick={alFiltrar}>
            <IconoAjustes tamano={18} />
            Filtros
          </button>
        )}
      </div>
    </>
  );
}

