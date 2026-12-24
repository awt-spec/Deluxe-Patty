"use client";

import Link from "next/link";
import { useLayoutEffect, useRef } from "react";
import { NIVEL_INTERES, razonesEnFrase, type FilaLista } from "@/lib/crm/lista-clientes";
import { AYUDA_ETAPA, ETAPAS, NOMBRE_ETAPA, type Etapa } from "@/lib/crm/perfil";
import { EnlaceWhatsApp } from "../../conversaciones/enlace-whatsapp";
import { IconoAgenda, IconoAtras, IconoCerrar, IconoChats, IconoCheck, IconoEstrella, IconoFlecha, IconoLapiz, IconoPersonas, IconoReloj, IconoTablero, IconoTelefono } from "../../iconos";
import { LugarDelAviso } from "../../ui/aviso-flotante";
import { anotarActividad, cumplirSeguimiento, deshacerCambio, guardarSeguimiento, posponerSeguimiento } from "../acciones";
import type { useAcciones } from "./acciones-cliente";

// El «⋯» de cada cliente. Es una sola ventana para toda la lista: se pone junto al botón que se tocó (arriba si abajo no cabe) y en el
// teléfono sube desde abajo. Se recorre con las flechas y se cierra con Escape, al tocar fuera o si su botón sale de la vista.

export type PaginaMenu = "todo" | "etapa" | "recordar";
export interface MenuAbierto {
  fila: FilaLista;
  boton: HTMLElement;
  pagina: PaginaMenu;
}

const DIAS = [
  { dias: "1", nombre: "Mañana" },
  { dias: "3", nombre: "En 3 días" },
  { dias: "7", nombre: "En una semana" },
];
const TITULO: Record<PaginaMenu, string> = { todo: "Qué hacer", etapa: "Mover a…", recordar: "Recordármelo" };

export function MenuCliente({
  abierto,
  alCerrar,
  alCambiar,
  acciones,
}: {
  abierto: MenuAbierto | null;
  alCerrar: () => void;
  alCambiar: (pagina: PaginaMenu) => void;
  acciones: ReturnType<typeof useAcciones>;
}) {
  const ref = useRef<HTMLDialogElement>(null);

  useLayoutEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (!abierto) {
      if (d.open) d.close();
      return;
    }
    const cambio = d.open;
    if (!cambio) d.showModal();
    colocar(d, abierto.boton);
    // De una página del menú a otra, el foco va a su primera opción: la que se tocó ya no está.
    if (cambio) d.querySelector<HTMLElement>(".u-menu-opcion")?.focus();
    // La página puede venir deslizándose todavía cuando se toca el botón: el menú se va con él en vez de cerrarse solo.
    const seguir = (e: Event) => {
      if (e.target instanceof Node && !d.contains(e.target) && !colocar(d, abierto.boton)) alCerrar();
    };
    document.addEventListener("scroll", seguir, { capture: true, passive: true });
    return () => document.removeEventListener("scroll", seguir, { capture: true });
  }, [abierto, alCerrar]);

  const flechas = (e: React.KeyboardEvent) => {
    if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(e.key)) return;
    const opciones = [...(ref.current?.querySelectorAll<HTMLElement>(".u-menu-opcion:not(:disabled)") ?? [])];
    const i = opciones.indexOf(document.activeElement as HTMLElement);
    const va = e.key === "Home" ? 0 : e.key === "End" ? opciones.length - 1 : e.key === "ArrowDown" ? (i + 1) % opciones.length : (i - 1 + opciones.length) % opciones.length;
    e.preventDefault();
    opciones[va]?.focus();
  };

  const f = abierto?.fila;
  return (
    <dialog
      ref={ref}
      className="u-clientes-menu"
      aria-label={f ? `${TITULO[abierto.pagina]}: ${f.nombre}` : undefined}
      onClose={(e) => e.target === ref.current && alCerrar()}
      onKeyDown={flechas}
      onClick={(e) => {
        // Tocar fuera, o cualquier opción que ya hace lo suyo.
        if (e.target === ref.current || (e.target as HTMLElement).closest("a, button[data-cierra]")) alCerrar();
      }}
    >
      {f && (
        <div className="u-clientes-menu-caja">
          <p className="u-clientes-menu-quien u-solo-tel">
            <strong>{f.nombre}</strong>
            <span className="u-suave">
              {NOMBRE_ETAPA[f.c.etapa as Etapa]} {f.enEtapa}
              {f.c.interes && ` · ${[NIVEL_INTERES[f.c.interes.nivel], razonesEnFrase(f.c.interes)].filter(Boolean).join(": ")}`}
            </span>
          </p>
          {abierto.pagina !== "todo" && (
            <button type="button" className="u-menu-opcion u-clientes-menu-atras" onClick={() => alCambiar("todo")}>
              <IconoAtras tamano={18} />
              <span className="u-menu-texto">{TITULO[abierto.pagina]}</span>
            </button>
          )}
          {abierto.pagina === "todo" ? <Todo f={f} acciones={acciones} ir={alCambiar} /> : abierto.pagina === "etapa" ? <Etapas f={f} acciones={acciones} /> : <Recordar f={f} acciones={acciones} />}
        </div>
      )}
      <LugarDelAviso />
    </dialog>
  );
}

/** Debajo del botón y pegado a su derecha; si no cabe, arriba. En el teléfono manda el CSS. Dice si el botón sigue a la vista. */
function colocar(d: HTMLDialogElement, boton: HTMLElement): boolean {
  if (window.matchMedia("(max-width: 899px)").matches) {
    d.style.removeProperty("left");
    d.style.removeProperty("top");
    return true;
  }
  const b = boton.getBoundingClientRect();
  if (!boton.isConnected || b.bottom < 0 || b.top > window.innerHeight) return false;
  const { width, height } = d.getBoundingClientRect();
  const margen = 8;
  const abajo = b.bottom + 6;
  const arriba = b.top - 6 - height;
  const y = abajo + height <= window.innerHeight - margen ? abajo : arriba >= margen ? arriba : window.innerHeight - margen - height;
  d.style.left = `${Math.max(margen, Math.min(b.right - width, window.innerWidth - margen - width))}px`;
  d.style.top = `${Math.max(margen, y)}px`;
  return true;
}

type Icono = (p: { tamano?: number }) => React.ReactNode;

function Opcion({ Icono, children, detalle, tono, sigue = false, puesta, alTocar }: { Icono: Icono; children: React.ReactNode; detalle?: React.ReactNode; tono?: "rojo"; /** Abre otra página del menú. */ sigue?: boolean; puesta?: boolean; alTocar: () => void }) {
  return (
    <button type="button" className="u-menu-opcion" data-tono={tono} data-cierra={sigue ? undefined : ""} aria-current={puesta ? "true" : undefined} onClick={alTocar}>
      <Icono tamano={19} />
      <span className="u-menu-texto">
        {children}
        {detalle && <small>{detalle}</small>}
      </span>
      {sigue && (
        <span className="u-clientes-menu-sigue">
          <IconoFlecha tamano={15} />
        </span>
      )}
    </button>
  );
}

type Pagina = { f: FilaLista; acciones: ReturnType<typeof useAcciones> };

function Todo({ f, acciones, ir }: Pagina & { ir: (pagina: PaginaMenu) => void }) {
  const { abrir, mover } = acciones;
  const { etapa, activo, chat, telefono, seguimiento_fecha } = f.c;
  const recordatorio = seguimiento_fecha && f.c.paso?.tipo === "recordatorio" && f.paso ? [f.paso.texto, f.paso.detalle].filter(Boolean).join(", ") : null;
  return (
    <>
      {f.porAnotar && (
        <Opcion Icono={IconoCheck} detalle={[f.porAnotar.casa, f.porAnotar.cuando].filter(Boolean).join(" · ")} alTocar={() => abrir("como", f)}>
          ¿Cómo te fue en la visita?
        </Opcion>
      )}
      {chat ? (
        <Link href={`/panel/conversaciones/${chat}`} className="u-menu-opcion">
          <IconoChats tamano={19} />
          <span className="u-menu-texto">Escribirle</span>
        </Link>
      ) : (
        <EnlaceWhatsApp telefono={telefono} texto="" accion={anotarActividad} datos={{ cliente: f.c.id, tipo: "mensaje" }} alDeshacer={deshacerCambio} className="u-menu-opcion">
          <IconoChats tamano={19} />
          <span className="u-menu-texto">
            Escribirle
            <small>Se abre tu WhatsApp</small>
          </span>
        </EnlaceWhatsApp>
      )}
      <a href={`tel:${telefono}`} className="u-menu-opcion">
        <IconoTelefono tamano={19} />
        <span className="u-menu-texto">
          Llamar
          <small>{f.telefono}</small>
        </span>
      </a>
      <Opcion Icono={IconoLapiz} alTocar={() => abrir("anotar", f)}>
        Anotar
      </Opcion>
      {etapa !== "perdido" && (
        <Opcion Icono={IconoReloj} sigue detalle={recordatorio} alTocar={() => ir("recordar")}>
          Recordármelo
        </Opcion>
      )}
      {activo &&
        (f.visita ? (
          <Link href={`/panel/agenda/visita/${f.visita}`} className="u-menu-opcion">
            <IconoAgenda tamano={19} />
            <span className="u-menu-texto">Ver su visita</span>
          </Link>
        ) : (
          <Link href={`/panel/agenda/nueva?cliente=${f.c.id}`} className="u-menu-opcion">
            <IconoAgenda tamano={19} />
            <span className="u-menu-texto">Agendar visita</span>
          </Link>
        ))}
      {etapa !== "perdido" && (
        <Opcion Icono={IconoTablero} sigue detalle={`Está en ${NOMBRE_ETAPA[etapa as Etapa]}`} alTocar={() => ir("etapa")}>
          Cambiar etapa
        </Opcion>
      )}
      <span className="u-menu-raya" role="separator" />
      {etapa === "perdido" ? (
        <>
          <Opcion Icono={IconoPersonas} detalle="Vuelve a Interesado" alTocar={() => mover(f, "interesado")}>
            Reabrir
          </Opcion>
          <Opcion Icono={IconoLapiz} detalle={f.perdida?.motivo ?? "No está anotado"} alTocar={() => abrir("perder", f)}>
            Por qué se perdió
          </Opcion>
        </>
      ) : (
        <Opcion Icono={IconoEstrella} detalle={etapa === "cerrado" ? undefined : "Compró o alquiló"} alTocar={() => abrir("cerrar", f)}>
          {etapa === "cerrado" ? "Cambiar el cierre" : "Cerró"}
        </Opcion>
      )}
      {activo && (
        <Opcion Icono={IconoCerrar} tono="rojo" alTocar={() => abrir("perder", f)}>
          Se perdió
        </Opcion>
      )}
    </>
  );
}

function Etapas({ f, acciones }: Pagina) {
  return (
    <>
      {ETAPAS.map((e) => {
        const suya = e === f.c.etapa;
        return (
          <Opcion key={e} Icono={suya ? IconoCheck : IconoFlecha} puesta={suya} detalle={suya ? "Aquí está" : AYUDA_ETAPA[e]} alTocar={() => !suya && acciones.mover(f, e)}>
            {NOMBRE_ETAPA[e]}
          </Opcion>
        );
      })}
    </>
  );
}

function Recordar({ f, acciones }: Pagina) {
  const cliente = f.c.id;
  const tiene = !!f.c.seguimiento_fecha;
  return (
    <>
      {tiene && (
        <>
          <Opcion Icono={IconoCheck} detalle={f.c.seguimiento_nota ?? undefined} alTocar={() => acciones.hacer(cumplirSeguimiento, { cliente })}>
            Ya lo hice
          </Opcion>
          <p className="u-menu-titulo">Dejarlo para</p>
        </>
      )}
      {DIAS.map((d) => (
        <Opcion key={d.dias} Icono={IconoReloj} alTocar={() => acciones.hacer(tiene ? posponerSeguimiento : guardarSeguimiento, { cliente, dias: d.dias })}>
          {d.nombre}
        </Opcion>
      ))}
      <Opcion Icono={IconoAgenda} alTocar={() => acciones.abrir("dia", f)}>
        Otro día…
      </Opcion>
      {tiene && (
        <Opcion Icono={IconoCerrar} tono="rojo" alTocar={() => acciones.hacer(guardarSeguimiento, { cliente, quitar: "si" })}>
          Quitar el recordatorio
        </Opcion>
      )}
    </>
  );
}
