"use client";

import { useEffect, useRef } from "react";
import { nombreArchivo } from "@/lib/panel/nombre-archivo";
import { IconoCerrar } from "./iconos";
import { IconoDescargar } from "./patty-iconos";
import { LugarDelAviso } from "./ui/aviso-flotante";

/** Un PDF o una imagen recién armados. `url`: blob: o data:, solo vive en esta página. */
export type Documento = { url: string; nombre: string; tipo: "pdf" | "png" };

/** El PDF o la imagen que armó la asistente, para verlo, descargarlo o abrirlo aparte. Se cierra con Escape, sin cerrar el chat. */
export function VisorPatty({ documento, alCerrar }: { documento: Documento; alCerrar: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const { url, nombre, tipo } = documento;
  useEffect(() => {
    const v = ref.current;
    if (v && !v.open) v.showModal();
  }, []);
  // Se cierra la ventana (y el foco vuelve al botón que la abrió) antes de quitarla.
  const cerrar = () => ref.current?.close();
  return (
    <dialog
      ref={ref}
      className="u-patty-visor"
      aria-label={tipo === "pdf" ? `Documento: ${nombre}` : `Imagen: ${nombre}`}
      onClose={(e) => {
        if (e.target === ref.current) alCerrar();
      }}
      onClick={(e) => {
        if (e.target === ref.current) cerrar();
      }}
    >
      <div className="u-patty-visor-cabeza">
        <h2 className="u-patty-visor-titulo">{nombre}</h2>
        <a href={url} download={nombreArchivo(nombre.replace(/\.[a-z]{3,4}$/i, ""), tipo, tipo === "pdf" ? "Documento" : "Imagen")} className="u-boton" data-tipo="primario" data-tamano="chico">
          <IconoDescargar tamano={16} /> Descargar
        </a>
        <a href={url} target="_blank" rel="noreferrer" className="u-boton u-solo-pc" data-tamano="chico">
          Abrir aparte
        </a>
        <button type="button" className="u-boton-icono" onClick={cerrar} aria-label={tipo === "pdf" ? "Cerrar el documento" : "Cerrar la imagen"}>
          <IconoCerrar tamano={18} />
        </button>
      </div>
      {tipo === "pdf" ? (
        <iframe src={url} title={nombre} className="u-patty-visor-pdf" />
      ) : (
        <div className="u-patty-visor-imagen">
          {/* eslint-disable-next-line @next/next/no-img-element -- imagen armada en el navegador (data:) */}
          <img src={url} alt={nombre} />
        </div>
      )}
      <LugarDelAviso />
    </dialog>
  );
}
