"use client";

import { useEffect, useRef, type KeyboardEvent, type RefObject } from "react";
import { seDetiene, type ArchivoListo, type Ocupada } from "@/lib/panel/patty-charla";
import type { CasaEnCurso } from "@/lib/panel/patty-conversaciones";
import { IconoCamara, IconoClip, IconoEnviar, IconoMicrofono, IconoTablero } from "./iconos";
import { AdjuntosPorEnviar } from "./patty-adjuntos";
import { archivosDe, minutosYSegundos } from "./patty-archivos";
import { useNotaDeVoz } from "./patty-grabadora";
import { IconoDetener } from "./patty-iconos";

/** Qué se espera que escriba ahora. */
function ayuda(nombre: string, casa: CasaEnCurso | null): string {
  if (!casa) return `Escríbele a ${nombre}`;
  const paso = casa.conTexto?.paso;
  return paso === "texto" ? "Pega el texto de la casa" : paso === "modo" ? "Suma algo más, si falta" : "Sigue con la casa";
}

/**
 * La caja de escribir: texto, clip, cámara, herramientas y nota de voz (se pasa a texto y queda aquí para revisarla). Mientras
 * contesta, el botón de enviar es «Detener».
 */
export function CajaPatty({
  cajaRef,
  nombre,
  texto,
  archivos,
  casa,
  ocupada,
  preparando,
  visible,
  herramientas,
  alEscribir,
  alEnviar,
  alDetener,
  alQuitar,
  alAdjuntar,
  alCamara,
  alRecibir,
  alFallar,
  enfocar,
}: {
  cajaRef: RefObject<HTMLTextAreaElement | null>;
  nombre: string;
  texto: string;
  archivos: ArchivoListo[];
  /** La casa que recibe lo que se escriba. */
  casa: CasaEnCurso | null;
  ocupada: Ocupada | null;
  /** Leyendo o achicando los archivos que se eligieron. */
  preparando: boolean;
  visible: boolean;
  /** El botón de las herramientas; en la bienvenida ya están a la vista. */
  herramientas: { abiertas: boolean; id: string; alTocar: () => void } | null;
  alEscribir: (texto: string) => void;
  alEnviar: () => void;
  alDetener: () => void;
  alQuitar: (ids: string[]) => void;
  alAdjuntar: () => void;
  alCamara: () => void;
  /** Archivos pegados en la caja. */
  alRecibir: (archivos: File[]) => void;
  alFallar: (motivo: string) => void;
  /** Devuelve el foco al chat: a la caja, o al chat entero en el teléfono (para no abrir el teclado). */
  enfocar: () => void;
}) {
  const voz = useNotaDeVoz({
    alTexto: (dicho) => {
      alEscribir(texto.trim() ? `${texto.trimEnd()} ${dicho}` : dicho);
      cajaRef.current?.focus();
    },
    alFallar,
  });
  const { cancelar } = voz;
  useEffect(() => {
    if (!visible) cancelar();
  }, [visible, cancelar]);

  // Al terminar de grabar se quita ese renglón con el botón que tenía el foco.
  const grabando = voz.estado === "grabando";
  const grababa = useRef(false);
  useEffect(() => {
    if (grababa.current && !grabando && visible) enfocar();
    grababa.current = grabando;
  }, [grabando, visible, enfocar]);

  // Crece con lo que se escribe (el tope lo pone el CSS). Escondida mide cero: se deja como estaba.
  useEffect(() => {
    const el = cajaRef.current;
    if (!el || !visible) return;
    el.style.height = "auto";
    if (el.scrollHeight) el.style.height = `${el.scrollHeight}px`;
  }, [cajaRef, texto, visible, voz.estado]);

  const vacia = !texto.trim() && archivos.length === 0;
  const pasando = voz.estado === "pasando";
  const apagada = preparando || pasando;

  function alTeclear(e: KeyboardEvent<HTMLTextAreaElement>) {
    // Como en el chat con un cliente: en computadora Enter manda y Mayús+Enter baja de línea; en el teléfono, Enter baja de línea.
    if (e.key !== "Enter" || e.shiftKey || e.nativeEvent.isComposing || !window.matchMedia("(pointer: fine)").matches) return;
    e.preventDefault();
    if (!ocupada && !apagada) alEnviar();
  }

  if (grabando) {
    return (
      <div
        className="u-patty-caja"
        onKeyDown={(e) => {
          if (e.key !== "Escape") return;
          e.preventDefault();
          cancelar();
        }}
      >
        <div className="u-patty-grabando">
          <button type="button" className="u-boton" data-tipo="liso" onClick={cancelar}>
            Cancelar
          </button>
          <span className="u-patty-reloj" role="timer" aria-label="Grabando">
            {minutosYSegundos(voz.segundos)}
          </span>
          <button type="button" className="u-boton" data-tipo="primario" onClick={voz.terminar} autoFocus>
            Pasar a texto
          </button>
        </div>
      </div>
    );
  }

  return (
    <form
      className="u-patty-caja"
      onSubmit={(e) => {
        e.preventDefault();
        if (!ocupada && !apagada) alEnviar();
      }}
    >
      {archivos.length > 0 && <AdjuntosPorEnviar adjuntos={archivos} alQuitar={alQuitar} />}
      <textarea
        ref={cajaRef}
        className="u-patty-texto"
        rows={1}
        value={texto}
        aria-label={`Mensaje para ${nombre}`}
        placeholder={pasando ? "Pasando tu nota de voz a texto…" : preparando ? "Preparando los archivos…" : ayuda(nombre, casa)}
        onChange={(e) => alEscribir(e.target.value)}
        onKeyDown={alTeclear}
        onPaste={(e) => {
          const pegados = archivosDe(e.clipboardData);
          // Al copiar de una página vienen el texto y su imagen: se queda el texto.
          if (!pegados.length || e.clipboardData.getData("text/plain")) return;
          e.preventDefault();
          alRecibir(pegados);
        }}
      />
      <div className="u-patty-caja-botones">
        <button type="button" className="u-boton-icono" onClick={alAdjuntar} disabled={apagada} aria-label="Adjuntar fotos, video, PDF, Word o Excel" title="Adjuntar">
          <IconoClip tamano={20} />
        </button>
        <button type="button" className="u-boton-icono u-solo-tel" onClick={alCamara} disabled={apagada} aria-label="Tomar una foto">
          <IconoCamara tamano={20} />
        </button>
        {herramientas && (
          <button type="button" className="u-patty-accion" onClick={herramientas.alTocar} aria-expanded={herramientas.abiertas} aria-controls={herramientas.id}>
            <IconoTablero tamano={17} /> Herramientas
          </button>
        )}
        {ocupada && seDetiene(ocupada) ? (
          <button type="button" className="u-patty-enviar" data-que="detener" onClick={alDetener} aria-label="Detener la respuesta" title="Detener">
            <IconoDetener tamano={20} />
          </button>
        ) : vacia ? (
          // Mientras el navegador pide permiso sigue encendido (tocarlo no hace nada): apagado perdería el foco, y Escape ya no cerraría el chat.
          <button type="button" className="u-patty-enviar" data-que="voz" onClick={() => void voz.empezar()} disabled={apagada || !!ocupada} aria-label="Grabar una nota de voz" title="Nota de voz">
            <IconoMicrofono tamano={20} />
          </button>
        ) : (
          <button type="submit" className="u-patty-enviar" disabled={apagada || !!ocupada} aria-label="Enviar">
            <IconoEnviar tamano={20} />
          </button>
        )}
      </div>
    </form>
  );
}
