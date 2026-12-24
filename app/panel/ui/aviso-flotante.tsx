"use client";

import { unstable_rethrow, useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { clasificarFalla, mensajeDeFalla } from "@/lib/panel/fallas";
import type { Resultado } from "@/lib/panel/resultado";
import { IconoCerrar, IconoCheck } from "../iconos";
import { recien } from "./dos-toques";

// El resultado de lo que se acaba de hacer, abajo y sin mover la pantalla: "Laura pasó a Visita · Deshacer".

interface Aviso {
  texto: string;
  tono?: "bien" | "mal";
  deshacer?: () => Promise<Resultado | void>;
  /** Ofrece recargar la página. */
  recargar?: boolean;
}

/** Sale con cada aviso, también el de deshacer: quien tenga una lista propia abierta (la campana) la vuelve a pedir. */
export const EVENTO = "u-avisar";

export function avisar(aviso: Aviso) {
  window.dispatchEvent(new CustomEvent<Aviso>(EVENTO, { detail: aviso }));
}

/** Falló sin que la acción contestara. Si el panel se publicó de nuevo con esta página abierta, repetir no sirve: ofrece recargarla. */
export function avisarFalla(e: unknown, texto: string) {
  avisar(clasificarFalla(e) === "vieja" ? { texto: mensajeDeFalla("vieja"), tono: "mal", recargar: true } : { texto, tono: "mal" });
}

const DURA = { bien: 6000, mal: 14000, deshacer: 12000 };

/** Con una ventana abierta (`<dialog>`), todo lo de afuera queda debajo y no se puede tocar: el aviso se pone adentro. */
function ventanaAbierta(): Element | null {
  const ventana = [...document.querySelectorAll("dialog[open]")].at(-1);
  return ventana ? (ventana.querySelector(":scope > .u-flotante-lugar") ?? ventana) : null;
}

export function AvisosFlotantes() {
  const [aviso, setAviso] = useState<(Aviso & { n: number }) | null>(null);
  const [trabajando, setTrabajando] = useState(false);
  const [ventana, setVentana] = useState<Element | null>(null);
  const router = useRouter();
  const cuenta = useRef(0);
  /** Cuándo salió: sale donde estaba el botón que se tocó, y un segundo toque seguido caería en «Deshacer». */
  const salio = useRef(0);
  const reloj = useRef<ReturnType<typeof setTimeout> | null>(null);
  const puesta = useRef<HTMLDivElement>(null);
  /** Dónde estaba el foco antes de entrar al aviso. */
  const antes = useRef<Element | null>(null);

  const parar = useCallback(() => {
    if (reloj.current) clearTimeout(reloj.current);
    reloj.current = null;
  }, []);
  const correr = useCallback(
    (a: Aviso) => {
      parar();
      reloj.current = setTimeout(() => setAviso(null), a.deshacer ? DURA.deshacer : DURA[a.tono ?? "bien"]);
    },
    [parar],
  );

  // Con el teclado, al irse el aviso el foco vuelve a donde estaba; si no, el siguiente Tab empieza desde arriba de la página. Con el dedo no:
  // volver a un campo abriría el teclado del teléfono.
  const devolverFoco = useCallback(() => {
    const suyo = document.activeElement;
    if (!suyo || !puesta.current?.contains(suyo) || !suyo.matches(":focus-visible")) return;
    const a = antes.current;
    const alContenido = () => document.getElementById("contenido")?.focus({ preventScroll: true });
    if (!(a instanceof HTMLElement) || !a.isConnected) return alContenido();
    a.focus({ preventScroll: true });
    // Lo que se deshizo puede llevarse ese botón un momento después: «Cambió la oferta» vuelve a ser «Anotar una oferta».
    setTimeout(() => document.activeElement === document.body && alContenido(), 600);
  }, []);

  useEffect(() => {
    const llega = (e: Event) => {
      const a = (e as CustomEvent<Aviso>).detail;
      devolverFoco();
      setTrabajando(false);
      setVentana(ventanaAbierta());
      salio.current = Date.now();
      setAviso({ ...a, n: ++cuenta.current });
      correr(a);
    };
    window.addEventListener(EVENTO, llega);
    return () => {
      window.removeEventListener(EVENTO, llega);
      parar();
    };
  }, [correr, parar, devolverFoco]);

  // La ventana puede cerrarse (o abrirse otra) con el aviso puesto: lo sigue.
  const puesto = aviso !== null;
  useEffect(() => {
    if (!puesto) return;
    const mirar = setInterval(() => setVentana(ventanaAbierta()), 250);
    return () => clearInterval(mirar);
  }, [puesto]);

  const deshacer = async () => {
    if (!aviso?.deshacer || trabajando || recien(salio.current)) return;
    parar();
    setTrabajando(true);
    try {
      const r = await aviso.deshacer();
      // Lo que se deshizo podía ser justo la página en que está (una casa recién creada): lo lleva de vuelta.
      if (r?.ok && r.ir) router.push(r.ir);
      avisar(r && !r.ok ? { texto: r.error, tono: "mal" } : { texto: r?.aviso ?? "Listo, quedó como estaba." });
    } catch (e) {
      unstable_rethrow(e);
      avisarFalla(e, "No se pudo deshacer. Revisa la conexión y vuelve a intentarlo.");
    }
  };

  const cerrar = () => {
    devolverFoco();
    setAviso(null);
  };

  const caja = aviso && (
    <div
      key={aviso.n}
      ref={puesta}
      className="u-flotante-aviso"
      data-tono={aviso.tono ?? "bien"}
      onPointerEnter={parar}
      onPointerLeave={() => correr(aviso)}
      onFocus={(e) => {
        parar();
        if (!e.currentTarget.contains(e.relatedTarget)) antes.current = e.relatedTarget;
      }}
      onBlur={() => correr(aviso)}
    >
      {aviso.tono !== "mal" && <IconoCheck tamano={18} />}
      <span className="u-flotante-texto">{aviso.texto}</span>
      {aviso.deshacer && (
        <button type="button" className="u-flotante-boton" onClick={deshacer} aria-disabled={trabajando || undefined}>
          {trabajando ? "Un momento…" : "Deshacer"}
        </button>
      )}
      {aviso.recargar && (
        <button type="button" className="u-flotante-boton" onClick={() => window.location.reload()}>
          Recargar
        </button>
      )}
      <button type="button" className="u-flotante-cerrar" aria-label="Cerrar el aviso" onClick={cerrar}>
        <IconoCerrar tamano={16} />
      </button>
    </div>
  );

  // La caja de afuera siempre está: así el lector de pantalla anuncia el texto cuando llega.
  return (
    <>
      <div className="u-flotante" role="status" aria-live="polite" data-patty="aviso-flotante">
        {!ventana && caja}
      </div>
      {ventana && caja && createPortal(ventana.classList.contains("u-flotante-lugar") ? caja : <div className="u-flotante">{caja}</div>, ventana)}
    </>
  );
}

/** El sitio del aviso dentro de una ventana: va siempre puesto, para que el lector de pantalla lo anuncie. */
export function LugarDelAviso() {
  return <div className="u-flotante u-flotante-lugar" role="status" aria-live="polite" />;
}
