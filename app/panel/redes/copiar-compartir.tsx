"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { compartir, puedeCompartir } from "@/lib/redes/compartir";
import { IconoCheck } from "../iconos";
import { avisar } from "../ui/aviso-flotante";
import { IconoCompartir, IconoCopiar } from "./iconos";

// Copiar y «Compartir» del teléfono, iguales en Redes sociales, el estudio de cada casa y la guía para subirlo.

interface Forma {
  children?: React.ReactNode;
  tipo?: "primario" | "suave" | "liso";
  chico?: boolean;
  ancho?: "todo";
  /** Nombre completo para quien no ve la pantalla, si el botón dice poco («Copiar la versión 2»). */
  etiqueta?: string;
  dataPatty?: string;
}

const forma = (p: Forma) => ({
  className: "u-boton",
  "data-tipo": p.tipo,
  "data-tamano": p.chico ? "chico" : undefined,
  "data-ancho": p.ancho,
  "aria-label": p.etiqueta,
  "data-patty": p.dataPatty,
});

/** Copia el texto y lo dice en el mismo botón. */
export function BotonCopiar({ texto, children = "Copiar el texto", ...p }: Forma & { texto: string }) {
  const [copiado, setCopiado] = useState(false);
  const reloj = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (reloj.current) clearTimeout(reloj.current);
    },
    [],
  );
  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(texto);
      setCopiado(true);
      if (reloj.current) clearTimeout(reloj.current);
      reloj.current = setTimeout(() => setCopiado(false), 2500);
    } catch {
      avisar({ texto: "Este navegador no dejó copiarlo. Selecciona el texto y cópialo a mano.", tono: "mal" });
    }
  };
  return (
    <>
      <button type="button" {...forma(p)} disabled={!texto.trim()} onClick={copiar}>
        {copiado ? <IconoCheck tamano={p.chico ? 16 : 18} /> : <IconoCopiar tamano={p.chico ? 16 : 18} />}
        {copiado ? "Copiado" : children}
      </button>
      <span className="u-oculto" role="status">
        {copiado ? "Quedó copiado." : ""}
      </span>
    </>
  );
}

const sinSuscripcion = () => () => {};

/** ¿Este aparato puede compartir un archivo de ese tipo (o texto)? Se sabe antes de tener el archivo. */
export function usePuedeCompartir(tipo: "image/png" | "video/mp4" | "video/webm" | "application/pdf" | "texto"): boolean {
  return useSyncExternalStore(
    sinSuscripcion,
    () => puedeCompartir(navigator, tipo === "texto" ? "x" : new File(["x"], `x.${tipo.split("/")[1]}`, { type: tipo })),
    () => false,
  );
}

/** Abre la lista de aplicaciones del teléfono con el archivo o el texto. Sin archivo todavía, sale apagado. */
export function BotonCompartir({ que, children = "Compartir", alternativa, ...p }: Forma & { que: File | string | null; alternativa: string }) {
  const [abriendo, setAbriendo] = useState(false);
  const abrir = async () => {
    if (!que || abriendo) return;
    setAbriendo(true);
    const r = await compartir(navigator, que);
    setAbriendo(false);
    if (r === "no_se_pudo") avisar({ texto: `No se pudo abrir la lista de aplicaciones. ${alternativa}`, tono: "mal" });
  };
  return (
    <button type="button" {...forma(p)} disabled={!que || abriendo} onClick={abrir}>
      <IconoCompartir tamano={p.chico ? 16 : 18} />
      {children}
    </button>
  );
}
