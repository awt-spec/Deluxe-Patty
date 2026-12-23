"use client";

import { useEffect, useState } from "react";
import { IconoMicrofono } from "../../iconos";
import { useNotaDeVoz } from "../../patty-grabadora";
import { ErrorDeCampo } from "../error-de-campo";

export const MAX_TEXTO = 500;

const reloj = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

/** La caja para contarlo con las palabras de uno, escribiendo o dictando. Lo dictado queda ahí para revisarlo. */
export function ConPalabras({
  asistente,
  caja,
  texto,
  alEscribir,
  alDictar,
}: {
  asistente: string;
  caja: React.RefObject<HTMLTextAreaElement | null>;
  texto: string;
  alEscribir: (texto: string) => void;
  /** Mientras se dicta no hay nada que mandar todavía. */
  alDictar: (dictando: boolean) => void;
}) {
  const [fallo, setFallo] = useState<string | null>(null);
  const voz = useNotaDeVoz({
    alTexto: (dicho) => {
      alEscribir([texto.trim(), dicho].filter(Boolean).join(" ").slice(0, MAX_TEXTO));
      caja.current?.focus();
    },
    alFallar: setFallo,
  });
  const dictando = voz.estado !== "quieta";
  useEffect(() => alDictar(dictando), [dictando, alDictar]);

  return (
    <div className="u-campo">
      <label htmlFor="apartar-texto" className="u-campo-nombre">
        Escríbelo o dilo como se lo dirías a {asistente}
      </label>
      <div className="u-horario-dicho">
        <textarea
          id="apartar-texto"
          ref={caja}
          name="texto"
          className="u-entrada"
          rows={3}
          maxLength={MAX_TEXTO}
          value={texto}
          placeholder="El martes tengo dentista de 2 a 4 y el viernes no trabajo"
          aria-describedby="apartar-texto-ayuda"
          onChange={(e) => alEscribir(e.target.value)}
          onKeyDown={(e) => {
            // Como en los chats: en computadora Enter manda y Mayús+Enter baja de línea; en el teléfono, Enter baja de línea.
            if (e.key !== "Enter" || e.shiftKey || e.nativeEvent.isComposing || !window.matchMedia("(pointer: fine)").matches) return;
            e.preventDefault();
            if (texto.trim() && !dictando) e.currentTarget.form?.requestSubmit();
          }}
          data-patty="apartar-ia-campo"
        />
        {voz.estado === "grabando" ? (
          <div className="u-horario-dictando">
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
            data-patty="apartar-ia-microfono"
          >
            <IconoMicrofono tamano={20} />
          </button>
        )}
      </div>
      <ErrorDeCampo de={["texto"]} />
      <p id="apartar-texto-ayuda" className="u-campo-ayuda" role="status">
        {voz.estado === "pasando" ? "Pasando tu voz a texto…" : (fallo ?? "También entiende «la otra semana estoy de vacaciones» o «quita lo del viernes».")}
      </p>
    </div>
  );
}
