"use client";

import { use, useEffect, useId, useRef, useState } from "react";
import { IconoMicrofono } from "../iconos";
import { useNotaDeVoz } from "../patty-grabadora";
import { ContextoFormulario } from "../ui/formulario-contexto";
import "./dictado.css";

const reloj = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

/** Una caja que se escribe o se dicta (saliendo de una visita, con el teléfono en la mano). Lo dictado queda ahí para revisarlo. */
export function CampoDictado({
  nombre,
  etiqueta,
  opcional,
  texto,
  alEscribir,
  alDictar,
  maximo,
  renglones = 2,
  marcador,
  ayuda,
  caja,
  enterManda = false,
  dataPatty,
  dataMicrofono,
}: {
  nombre: string;
  etiqueta: string;
  opcional?: boolean;
  texto: string;
  alEscribir: (texto: string) => void;
  /** Mientras se dicta no hay nada que mandar todavía. */
  alDictar: (dictando: boolean) => void;
  maximo: number;
  renglones?: number;
  marcador: string;
  ayuda: string;
  /** Para llevarle el cursor desde afuera. */
  caja?: React.RefObject<HTMLTextAreaElement | null>;
  /** Como en los chats: en computadora Enter manda y Mayús+Enter baja de línea; en el teléfono, Enter baja de línea. */
  enterManda?: boolean;
  dataPatty?: string;
  dataMicrofono?: string;
}) {
  const id = useId();
  const propia = useRef<HTMLTextAreaElement>(null);
  const ref = caja ?? propia;
  const { error } = use(ContextoFormulario);
  const malo = error?.campo === nombre && !error.seguir && !error.enlace ? error.texto : null;
  const [fallo, setFallo] = useState<string | null>(null);
  const voz = useNotaDeVoz({
    alTexto: (dicho) => {
      alEscribir([texto.trim(), dicho].filter(Boolean).join(" ").slice(0, maximo));
      ref.current?.focus();
    },
    alFallar: setFallo,
  });
  const dictando = voz.estado !== "quieta";
  useEffect(() => alDictar(dictando), [dictando, alDictar]);

  return (
    <div className="u-campo" data-error={malo ? "si" : undefined}>
      <label htmlFor={id} className="u-campo-nombre">
        {etiqueta}
        {opcional && <span className="u-campo-opcional"> (si quieres)</span>}
      </label>
      <div className="u-visita-dictado">
        <textarea
          id={id}
          ref={ref}
          name={nombre}
          className="u-entrada"
          rows={renglones}
          maxLength={maximo}
          value={texto}
          placeholder={marcador}
          aria-invalid={malo ? true : undefined}
          aria-describedby={malo ? `${id}-error` : `${id}-ayuda`}
          onChange={(e) => alEscribir(e.target.value)}
          onKeyDown={(e) => {
            if (!enterManda || e.key !== "Enter" || e.shiftKey || e.nativeEvent.isComposing || !window.matchMedia("(pointer: fine)").matches) return;
            e.preventDefault();
            if (texto.trim() && !dictando) e.currentTarget.form?.requestSubmit();
          }}
          data-patty={dataPatty}
        />
        {voz.estado === "grabando" ? (
          <div className="u-visita-dictando">
            <span role="timer" aria-label="Grabando">
              Te escucho · {reloj(voz.segundos)}
            </span>
            <button type="button" className="u-boton" data-tipo="liso" onClick={voz.cancelar}>
              Cancelar
            </button>
            <button type="button" className="u-boton" data-tipo="suave" onClick={voz.terminar} autoFocus>
              Listo
            </button>
          </div>
        ) : (
          <button
            type="button"
            className="u-boton-icono"
            aria-label="Dictar con la voz"
            aria-disabled={dictando}
            onClick={() => {
              setFallo(null);
              void voz.empezar();
            }}
            data-patty={dataMicrofono}
          >
            <IconoMicrofono tamano={20} />
          </button>
        )}
      </div>
      {malo && (
        <p className="u-campo-error" id={`${id}-error`} role="alert">
          {malo}
        </p>
      )}
      <p className="u-campo-ayuda" id={`${id}-ayuda`} role="status">
        {voz.estado === "pasando" ? "Pasando tu voz a texto…" : (fallo ?? ayuda)}
      </p>
    </div>
  );
}
