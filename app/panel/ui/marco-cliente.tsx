"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { anotarFicha } from "@/lib/panel/ultimas-fichas";
import { abrirBuscador } from "./abrir-buscador";
import { CargaAlPedir } from "./carga";

const traerBuscador = () => import("./buscador").then((m) => m.Buscador);
const traerAvisos = () => import("./avisos").then((m) => m.Avisos);

/** Lo que se abre encima de cualquier pantalla (buscador y avisos): se descarga la primera vez que se pide. */
export function MarcoCliente({ asistente, corredor }: { asistente: string; corredor: string }) {
  const ruta = usePathname();
  useEffect(() => anotarFicha(corredor, ruta), [corredor, ruta]);
  // Ctrl/⌘+K abre el buscador en cualquier tamaño, también con el cursor en un campo (como en los demás programas).
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === "k") {
        e.preventDefault();
        abrirBuscador();
      }
    };
    window.addEventListener("keydown", tecla);
    return () => window.removeEventListener("keydown", tecla);
  }, []);
  return (
    <>
      <CargaAlPedir evento="abrir-buscador" traer={traerBuscador} props={{ asistente, corredor }} />
      <CargaAlPedir evento="abrir-avisos" traer={traerAvisos} props={{ asistente }} />
    </>
  );
}
