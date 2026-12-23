"use client";

import Link from "next/link";
import { unstable_rethrow } from "next/navigation";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { Casa } from "@/lib/crm/casas";
import { cerrada, nombreEstado, precioDe, rutaDelAnuncio } from "@/lib/crm/lista-casas";
import {
  IconoAnuncio,
  IconoCandado,
  IconoCasa,
  IconoDocumento,
  IconoEnviar,
  IconoLapiz,
  IconoLlave,
  IconoMegafono,
  IconoPersonas,
  IconoReloj,
  IconoSelector,
  IconoTablero,
} from "../../iconos";
import { fichaDeCasaPatty } from "../../patty-herramientas-acciones";
import { avisar, LugarDelAviso } from "../../ui/aviso-flotante";
import type { useAccionesDeCasa } from "./acciones-casa";

// El «⋯» de cada casa. Es una sola ventana para toda la lista: se pone junto al botón que se tocó (arriba si abajo no cabe) y en el
// teléfono sube desde abajo. Se recorre con las flechas y se cierra con Escape, al tocar fuera o si su botón sale de la vista.

export interface MenuAbierto {
  casa: Casa;
  boton: HTMLElement;
}
type Acciones = ReturnType<typeof useAccionesDeCasa>;

export function MenuCasa({ abierto, alCerrar, acciones }: { abierto: MenuAbierto | null; alCerrar: () => void; acciones: Acciones }) {
  const ref = useRef<HTMLDialogElement>(null);

  useLayoutEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (!abierto) {
      if (d.open) d.close();
      return;
    }
    if (!d.open) d.showModal();
    colocar(d, abierto.boton);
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

  const c = abierto?.casa;
  const precio = c && precioDe(c);
  return (
    <dialog
      ref={ref}
      className="u-casas-menu"
      aria-label={c ? `Qué hacer con ${c.titulo}` : undefined}
      onClose={(e) => e.target === ref.current && alCerrar()}
      onKeyDown={flechas}
      onClick={(e) => {
        // Tocar fuera, o cualquier opción que ya hace lo suyo.
        if (e.target === ref.current || (e.target as HTMLElement).closest("a, button[data-cierra]")) alCerrar();
      }}
    >
      {c && (
        <div className="u-casas-menu-caja">
          <p className="u-casas-menu-cual u-solo-tel">
            <strong>{c.titulo}</strong>
            <span className="u-suave">{[c.codigo, nombreEstado(c.estado), precio && `${precio.monto}${precio.alMes ? " al mes" : ""}`].filter(Boolean).join(" · ")}</span>
          </p>
          <Opciones key={c.id} c={c} acciones={acciones} alCerrar={alCerrar} />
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

function Contenido({ Icono, children, detalle }: { Icono: Icono; children: React.ReactNode; detalle?: React.ReactNode }) {
  return (
    <>
      <Icono tamano={19} />
      <span className="u-menu-texto">
        {children}
        {detalle && <small>{detalle}</small>}
      </span>
    </>
  );
}

function Ir({ href, fuera = false, ...x }: { href: string; fuera?: boolean; Icono: Icono; children: React.ReactNode; detalle?: React.ReactNode }) {
  return (
    <Link href={href} className="u-menu-opcion" {...(fuera && { target: "_blank", rel: "noreferrer" })}>
      <Contenido {...x} />
    </Link>
  );
}
function Hacer({ alTocar, ...x }: { alTocar: () => void; Icono: Icono; children: React.ReactNode; detalle?: React.ReactNode }) {
  return (
    <button type="button" className="u-menu-opcion" data-cierra="" onClick={alTocar}>
      <Contenido {...x} />
    </button>
  );
}
const Raya = () => <span className="u-menu-raya" role="separator" />;

const cuantos = (n: number) => `${n} ${n === 1 ? "cliente" : "clientes"}`;

function Opciones({ c, acciones, alCerrar }: { c: Casa; acciones: Acciones; alCerrar: () => void }) {
  const { abrir, reactivar } = acciones;
  const ficha = `/panel/propiedades/${c.id}`;
  const alquiler = c.operacion === "alquiler";
  const yaCerro = cerrada(c);
  const pausada = c.estado === "inactiva";
  const leSirve = c.sirve.sinProponer ?? 0;
  const { anuncio } = c;
  return (
    <>
      {pausada && (
        <>
          <Hacer Icono={IconoCasa} detalle="Vuelve a estar en oferta" alTocar={() => reactivar(c)}>
            Volver a ofrecerla
          </Hacer>
          <Hacer Icono={IconoReloj} detalle={c.pausa?.motivo ?? "No está anotado"} alTocar={() => abrir("pausar", c)}>
            Por qué está pausada
          </Hacer>
          <Raya />
        </>
      )}
      {yaCerro && c.cierre && (
        <Ir Icono={IconoPersonas} href={`/panel/clientes/${c.cierre.clienteId}`} detalle={c.cierre.cliente}>
          {alquiler ? "A quién se la alquilaste" : "A quién se la vendiste"}
        </Ir>
      )}
      {yaCerro && !c.cierre && (
        <Hacer Icono={IconoPersonas} detalle={c.cerroOtro ? "La cerró otro corredor" : "Falta a quién y en cuánto"} alTocar={() => abrir("vender", c)}>
          {alquiler ? "Anotar el alquiler" : "Anotar la venta"}
        </Hacer>
      )}
      {c.enOferta && (
        <Ir Icono={IconoEnviar} href={`${ficha}?hacer=proponer`} detalle={leSirve > 0 && `Le puede servir a ${cuantos(leSirve)}`}>
          Mandársela a un cliente
        </Ir>
      )}
      <FichaPdf casa={c.id} alCerrar={alCerrar} />
      {(c.enOferta || anuncio.id) && (
        <Ir Icono={IconoAnuncio} href={rutaDelAnuncio(c)} fuera={anuncio.situacion === "solo_enlace"} detalle={anuncio.texto}>
          {anuncio.situacion === "ninguno" ? "Preparar el anuncio" : "Anuncio"}
        </Ir>
      )}
      <Ir Icono={IconoMegafono} href={`${ficha}/redes`}>
        Imagen y video para redes
      </Ir>
      <Raya />
      {c.enOferta && (
        <Hacer Icono={IconoCandado} detalle={c.reserva?.cliente && `${c.reserva.anotada ? "La reservó" : "La está negociando"} ${c.reserva.cliente}`} alTocar={() => abrir("reservar", c)}>
          {c.estado === "reservada" ? "La reserva" : "Reservar"}
        </Hacer>
      )}
      {!yaCerro && (
        <Hacer Icono={IconoLlave} alTocar={() => abrir("vender", c)}>
          {alquiler ? "Ya se alquiló" : "Ya se vendió"}
        </Hacer>
      )}
      {c.enOferta && (
        <Hacer Icono={IconoReloj} detalle="Dejar de ofrecerla un tiempo" alTocar={() => abrir("pausar", c)}>
          Pausar
        </Hacer>
      )}
      {yaCerro && (
        <Hacer Icono={IconoCasa} detalle={alquiler ? "Se desocupó" : "Se cayó la venta"} alTocar={() => abrir("reactivar", c)}>
          Volver a ofrecerla
        </Hacer>
      )}
      <Hacer Icono={IconoSelector} detalle={c.delSitio && "Lo manda tu sitio web"} alTocar={() => abrir("precio", c)}>
        {yaCerro ? "Corregir el precio de lista" : "Cambiar el precio"}
      </Hacer>
      <Ir Icono={IconoLapiz} href={`${ficha}?ver=datos`} detalle={c.delSitio && "Casi todos los manda tu sitio web"}>
        Cambiar datos
      </Ir>
      <Ir Icono={IconoTablero} href={`/panel/propiedades/comparar?casas=${c.id}`}>
        Compararla con otra
      </Ir>
    </>
  );
}

/** La ficha en PDF se arma en el momento. El menú se queda abierto mientras tanto: si el navegador frena la ventana, ahí queda el enlace. */
function FichaPdf({ casa, alCerrar }: { casa: string; alCerrar: () => void }) {
  const [estado, setEstado] = useState<"nada" | "armando" | { url: string }>("nada");
  const vigente = useRef(true);
  useEffect(() => {
    vigente.current = true;
    return () => {
      vigente.current = false;
    };
  }, []);
  const armar = async () => {
    if (estado === "armando") return;
    setEstado("armando");
    try {
      const r = await fichaDeCasaPatty(casa);
      // Cerró el menú mientras se armaba: ya no la quiere.
      if (!vigente.current) return;
      if (!r.ok) {
        avisar({ texto: r.motivo, tono: "mal" });
        setEstado("nada");
        return;
      }
      setEstado({ url: r.url });
      const ventana = window.open(r.url, "_blank");
      if (!ventana) return;
      ventana.opener = null;
      alCerrar();
    } catch (e) {
      unstable_rethrow(e);
      if (!vigente.current) return;
      avisar({ texto: "No pude armar la ficha. Revisa la conexión y vuelve a intentarlo.", tono: "mal" });
      setEstado("nada");
    }
  };
  if (typeof estado === "object")
    return (
      <a href={estado.url} target="_blank" rel="noreferrer" className="u-menu-opcion">
        <Contenido Icono={IconoDocumento} detalle="Ya está lista">
          Abrir la ficha PDF
        </Contenido>
      </a>
    );
  return (
    <button type="button" className="u-menu-opcion" aria-disabled={estado === "armando"} aria-busy={estado === "armando"} onClick={() => void armar()}>
      <Contenido Icono={IconoDocumento} detalle={<span role="status">{estado === "armando" ? "Armándola, un momento…" : "Para mandar por WhatsApp"}</span>}>
        Ficha PDF
      </Contenido>
    </button>
  );
}
