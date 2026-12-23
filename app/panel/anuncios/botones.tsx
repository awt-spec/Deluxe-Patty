"use client";

import { useRef } from "react";
import type { AccionAnuncio } from "@/lib/anuncios/pantalla";
import { IconoAgenda, IconoAgregar, IconoCerrar, IconoCheck, IconoDocumento, IconoEnlace, IconoInfo, IconoLapiz, IconoMas, IconoMegafono, IconoPantalla, IconoRayo, IconoReloj } from "../iconos";
import { Menu, OpcionMenu } from "../ui/menu";
import { BotonEnlace } from "../ui/piezas";
import { useAccion } from "../ui/usar-accion";
import { deshacerAnuncio, pausarAnuncio, quitarAnuncio, reactivarAnuncio } from "./acciones";
import { useVentanas, type AnuncioAbierto } from "./ventanas";

// Lo que se toca en Anuncios: el botón de lo que pide cada uno y el menú con todo lo demás.

const OPCION: Record<AccionAnuncio, { texto: string; Icono: typeof IconoCheck }> = {
  publicar: { texto: "Publicarlo paso a paso", Icono: IconoMegafono },
  renovar: { texto: "Ya lo renové", Icono: IconoCheck },
  reactivar: { texto: "Reactivarlo", Icono: IconoRayo },
  fecha: { texto: "Cambiar la fecha", Icono: IconoAgenda },
  pausar: { texto: "Ya lo pausé", Icono: IconoReloj },
  preparar: { texto: "Preparar otro texto", Icono: IconoLapiz },
  abrir: { texto: "Abrir en Encuentra24", Icono: IconoEnlace },
  quitar: { texto: "Ya lo quité", Icono: IconoCerrar },
  descartar: { texto: "Descartarlo", Icono: IconoCerrar },
};
/** Las que anotan aquí algo que ya se hizo allá. */
const ANOTA: AccionAnuncio[] = ["renovar", "reactivar", "fecha", "pausar", "quitar"];

/** Hace una acción: con su ventana si hay algo que elegir y, si no, de una vez (todas se deshacen). `preguntar`: antes de quitarlo. */
function useHacer(anuncio: AnuncioAbierto, preguntar: boolean) {
  const abrir = useVentanas();
  const { ocupado, hacer } = useAccion();
  const tocar = (accion: AccionAnuncio) => {
    if (accion === "preparar") return abrir({ ventana: "preparar", casa: anuncio.casa });
    if (accion === "renovar" || accion === "fecha" || (preguntar && (accion === "quitar" || accion === "descartar"))) return abrir({ ventana: accion, anuncio });
    const directa = { pausar: pausarAnuncio, reactivar: reactivarAnuncio, quitar: quitarAnuncio, descartar: quitarAnuncio }[accion as "pausar" | "reactivar" | "quitar" | "descartar"];
    hacer(directa, { id: anuncio.id }, { alDeshacer: deshacerAnuncio });
  };
  return { ocupado, tocar };
}

export function BotonAnuncio({
  accion,
  anuncio,
  texto = OPCION[accion].texto,
  corto,
  tipo,
  chico = false,
  className,
  dataPatty,
}: {
  accion: AccionAnuncio;
  anuncio: AnuncioAbierto;
  texto?: string;
  /** Cómo empieza `texto`, para el teléfono: "Publicarlo". */
  corto?: string;
  tipo?: "primario" | "suave" | "liso";
  chico?: boolean;
  className?: string;
  dataPatty?: string;
}) {
  const { ocupado, tocar } = useHacer(anuncio, false);
  const etiqueta = `${texto}: ${anuncio.nombre}`;
  const visible = corto && texto.startsWith(corto) ? (
    <span>
      {corto}
      <span className="u-solo-pc">{texto.slice(corto.length)}</span>
    </span>
  ) : (
    texto
  );
  if (accion === "publicar" || accion === "abrir") {
    const href = accion === "publicar" ? `/panel/anuncios/${anuncio.id}/publicar` : anuncio.url;
    return href ? (
      <BotonEnlace href={href} fuera={accion === "abrir"} tipo={tipo} chico={chico} className={className} etiqueta={etiqueta} dataPatty={dataPatty}>
        {visible}
      </BotonEnlace>
    ) : null;
  }
  return (
    <button
      type="button"
      className={["u-boton", className].filter(Boolean).join(" ")}
      data-tipo={tipo}
      data-tamano={chico ? "chico" : undefined}
      data-patty={dataPatty}
      aria-label={etiqueta}
      aria-busy={ocupado}
      disabled={ocupado}
      onClick={() => tocar(accion)}
    >
      {ocupado ? "Guardando…" : visible}
    </button>
  );
}

/** «⋯»: todo lo que se puede hacer con un anuncio. `ver`: en la lista, la primera opción lo abre. */
export function MenuAnuncio({ acciones, anuncio, ver = false }: { acciones: AccionAnuncio[]; anuncio: AnuncioAbierto; ver?: boolean }) {
  const caja = useRef<HTMLSpanElement>(null);
  const { ocupado, tocar } = useHacer(anuncio, true);
  const elegir = (accion: AccionAnuncio) => {
    // La opción desaparece con el menú: así, al cerrar la ventana, el foco vuelve a este botón.
    caja.current?.querySelector<HTMLElement>("button[aria-expanded]")?.focus();
    tocar(accion);
  };
  const opcion = (accion: AccionAnuncio) => {
    const { texto, Icono } = OPCION[accion];
    const href = accion === "publicar" ? `/panel/anuncios/${anuncio.id}/publicar` : accion === "abrir" ? (anuncio.url ?? undefined) : undefined;
    return (
      <OpcionMenu key={accion} href={href} fuera={accion === "abrir"} Icono={Icono} tono={accion === "quitar" || accion === "descartar" ? "rojo" : undefined} alTocar={() => elegir(accion)}>
        {texto}
      </OpcionMenu>
    );
  };
  const anotar = acciones.filter((x) => ANOTA.includes(x));
  const otras = acciones.filter((x) => !ANOTA.includes(x));
  if (!acciones.length && !ver) return null;
  return (
    <span className="u-anuncios-menu" ref={caja} aria-busy={ocupado}>
      <Menu className="u-boton-icono" boton={<IconoMas tamano={20} />} etiqueta={`Más acciones de ${anuncio.nombre}`}>
        {ver && (
          <OpcionMenu href={`/panel/anuncios/${anuncio.id}`} Icono={IconoDocumento}>
            Ver el anuncio
          </OpcionMenu>
        )}
        {otras.map(opcion)}
        {anotar.length > 0 && (
          <>
            {(ver || otras.length > 0) && <div className="u-menu-raya" />}
            <p className="u-menu-titulo">Si ya lo hiciste en Encuentra24</p>
            {anotar.map(opcion)}
          </>
        )}
      </Menu>
    </span>
  );
}

/** «Preparar un anuncio»: abre la hoja para elegir la casa. */
export function BotonPreparar({
  casa = null,
  texto = "Preparar un anuncio",
  tipo = "primario",
  chico = false,
  dataPatty,
}: {
  casa?: string | null;
  texto?: string;
  tipo?: "primario" | "suave";
  chico?: boolean;
  dataPatty?: string;
}) {
  const abrir = useVentanas();
  return (
    <button type="button" className="u-boton" data-tipo={tipo} data-tamano={chico ? "chico" : undefined} data-patty={dataPatty} onClick={() => abrir({ ventana: "preparar", casa })}>
      {!chico && <IconoAgregar tamano={18} />}
      {texto}
    </button>
  );
}

export function MenuAyuda() {
  const abrir = useVentanas();
  const caja = useRef<HTMLSpanElement>(null);
  return (
    <span className="u-anuncios-menu" ref={caja}>
      <Menu boton="Más" etiqueta="Más sobre los anuncios">
        <OpcionMenu
          Icono={IconoInfo}
          alTocar={() => {
            caja.current?.querySelector<HTMLElement>("button[aria-expanded]")?.focus();
            abrir({ ventana: "como" });
          }}
        >
          Cómo funciona
        </OpcionMenu>
        <OpcionMenu href="/panel/duenos/extension" Icono={IconoPantalla} detalle="Llena el formulario de Encuentra24">
          La extensión de Chrome
        </OpcionMenu>
      </Menu>
    </span>
  );
}

/** Uno que ya se quitó, de vuelta en la lista: lo mismo que el «Deshacer» del momento, para quien se dio cuenta después. */
export function BotonVolver({ anuncio, estado }: { anuncio: AnuncioAbierto; estado: "borrador" | "activo" | "vencido" }) {
  const { ocupado, hacer } = useAccion();
  const vence = anuncio.vence_en ?? "";
  return (
    <button
      type="button"
      className="u-boton"
      disabled={ocupado}
      aria-busy={ocupado}
      onClick={() => hacer(deshacerAnuncio, { id: anuncio.id, desde: "eliminado", desde_vence: vence, estado, vence_en: vence, enlace: estado === "borrador" ? "" : "si" })}
    >
      {ocupado ? "Guardando…" : "Volver a ponerlo"}
    </button>
  );
}
