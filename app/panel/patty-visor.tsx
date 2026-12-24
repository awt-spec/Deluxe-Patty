"use client";

import { useEffect, useRef } from "react";
import { IconoCerrar, IconoDocumento } from "./iconos";
import { IconoDescargar } from "./patty-iconos";
import { useTelefono } from "./patty-medidas";
import { BotonCompartir, usePuedeCompartir } from "./redes/copiar-compartir";
import { LugarDelAviso } from "./ui/aviso-flotante";

/** Un PDF o una imagen recién armados. `url`: blob:, solo vive en esta página. */
export type Documento = { url: string; archivo: File; tipo: "pdf" | "png" };

/** El PDF o la imagen que armó la asistente, para verlo, mandarlo, descargarlo o abrirlo aparte. Se cierra con Escape, sin cerrar el chat. */
export function VisorPatty({ documento, alCerrar }: { documento: Documento; alCerrar: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const { url, archivo, tipo } = documento;
  const pdf = tipo === "pdf";
  // En el teléfono casi siempre es para mandarlo por WhatsApp; en la computadora, para guardarlo.
  const paraMandar = useTelefono();
  const compartir = usePuedeCompartir(pdf ? "application/pdf" : "image/png") && paraMandar;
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
      aria-label={`${pdf ? "Documento" : "Imagen"}: ${archivo.name}`}
      onClose={(e) => {
        if (e.target === ref.current) alCerrar();
      }}
      onClick={(e) => {
        if (e.target === ref.current) cerrar();
      }}
    >
      <h2 className="u-patty-visor-titulo">{archivo.name}</h2>
      <div className="u-patty-visor-acciones">
        {compartir && <BotonCompartir que={archivo} tipo="primario" alternativa="Usa «Descargar»." />}
        <a href={url} download={archivo.name} className="u-boton" data-tipo={compartir ? undefined : "primario"}>
          <IconoDescargar tamano={16} /> Descargar
        </a>
        <a href={url} target="_blank" rel="noreferrer" className="u-boton u-solo-pc">
          Abrir aparte
        </a>
      </div>
      <button type="button" className="u-boton-icono u-patty-visor-cerrar" onClick={cerrar} aria-label={pdf ? "Cerrar el documento" : "Cerrar la imagen"}>
        <IconoCerrar tamano={18} />
      </button>
      {!pdf ? (
        <div className="u-patty-visor-cuerpo">
          {/* eslint-disable-next-line @next/next/no-img-element -- imagen armada en el navegador (blob:) */}
          <img src={url} alt={archivo.name} />
        </div>
      ) : navigator.pdfViewerEnabled === false ? (
        <div className="u-patty-visor-cuerpo u-patty-visor-sin">
          <span className="u-icono-caja" data-tono="rojo" aria-hidden>
            <IconoDocumento tamano={20} />
          </span>
          <p>Está listo. Este navegador no lo enseña aquí: descárgalo para verlo.</p>
        </div>
      ) : (
        <iframe src={url} title={archivo.name} className="u-patty-visor-pdf" />
      )}
      <LugarDelAviso />
    </dialog>
  );
}
