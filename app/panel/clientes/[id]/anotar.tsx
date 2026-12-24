"use client";

import { useEffect, useRef, useState } from "react";
import { ANOTAR, TEXTO_MAXIMO } from "@/lib/crm/actividades";
import { LIMITES } from "@/lib/panel/texto-libre";
import { BotonEnviar } from "../../boton-enviar";
import { FormularioConBorrador } from "../../cerebro/formulario";
import { CampoArea, CampoTexto } from "../../ui/campos";
import { anotarActividad, deshacerCambio } from "../acciones";
import { DIAS } from "./opciones";

/**
 * Anotar lo que pasó con un cliente. Con escribirlo y tocar Enter basta: queda como nota. Qué fue (una llamada, un mensaje…) y cuándo
 * volver a hablarle se eligen si hace falta. La misma en la Historia y en la hoja del teléfono. Lo que se escribió y no se anotó (entró una
 * llamada, se tocó «Atrás») sigue ahí al volver.
 */
export function Anotar({ cliente, recordatorio, enHoja = false, alListo }: { cliente: string; /** El que ya tiene: si no se elige otro día, se queda. */ recordatorio: { nota: string | null } | null; enHoja?: boolean; alListo?: () => void }) {
  const [escrito, setEscrito] = useState("");
  const [tipo, setTipo] = useState("");
  const [dias, setDias] = useState("");
  const caja = useRef<HTMLDivElement>(null);
  const empezo = enHoja || !!escrito.trim() || !!tipo;
  // Lo que quedó sin anotar se repone sin pasar por aquí.
  useEffect(() => setEscrito(caja.current?.querySelector("textarea")?.value ?? ""), []);
  const listo = () => {
    // Vacía, o con lo que se siguió escribiendo mientras se guardaba lo de antes.
    setEscrito(caja.current?.querySelector("textarea")?.value ?? "");
    setTipo("");
    setDias("");
    alListo?.();
  };
  return (
    <FormularioConBorrador nombre={enHoja ? "anotar-hoja" : "anotar"} accion={anotarActividad} alDeshacer={deshacerCambio} alListo={listo} limpiar className={`u-cliente-anotar${enHoja ? " u-cliente-anotar-hoja" : ""}`} etiqueta="Anotar lo que pasó">
      <input type="hidden" name="cliente" value={cliente} />
      <input type="hidden" name="tipo" value={tipo} />
      <div
        ref={caja}
        className="u-cliente-anotar-texto"
        onChange={(e) => {
          if (e.target instanceof HTMLTextAreaElement) setEscrito(e.target.value);
        }}
        onKeyDown={(e) => {
          // Enter anota; con Mayúsculas baja un renglón.
          if (e.key !== "Enter" || e.shiftKey || e.nativeEvent.isComposing || !(e.target instanceof HTMLTextAreaElement)) return;
          e.preventDefault();
          if (e.target.value.trim() || tipo) e.target.form?.requestSubmit();
        }}
      >
        <CampoArea nombre="texto" etiqueta="Cuéntalo en una frase" sinEtiqueta={!enHoja} renglones={enHoja ? 3 : 1} maximo={TEXTO_MAXIMO} marcador={enHoja ? "Quiere verla otra vez con la esposa" : "Escribe qué pasó y toca Enter"} />
      </div>
      <fieldset className="u-campo u-fichas">
        <legend className={enHoja ? "u-campo-nombre" : "u-oculto"}>Qué hiciste</legend>
        <span className="u-fichas-todas">
          {ANOTAR.map((a) => (
            <label key={a.tipo} className="u-ficha">
              <input type="checkbox" className="u-ficha-marca" checked={tipo === a.tipo} onChange={() => setTipo(tipo === a.tipo ? "" : a.tipo)} />
              <span className="u-ficha-texto">{a.boton}</span>
            </label>
          ))}
        </span>
      </fieldset>
      {empezo && (
        <fieldset className="u-campo u-fichas">
          <legend className="u-campo-nombre">¿Cuándo le vuelves a hablar?</legend>
          <span className="u-fichas-todas">
            {[{ valor: "", nombre: recordatorio ? "Dejar el que tiene" : "Sin recordatorio" }, ...DIAS].map((d) => (
              <label key={d.valor} className="u-ficha">
                <input type="radio" name="siguiente" value={d.valor} data-sin-borrador="" className="u-ficha-marca" checked={dias === d.valor} onChange={() => setDias(d.valor)} />
                <span className="u-ficha-texto">{d.nombre}</span>
              </label>
            ))}
          </span>
        </fieldset>
      )}
      {empezo && dias && <CampoTexto nombre="siguiente_nota" etiqueta="Qué tienes que hacer" opcional valor={recordatorio?.nota ?? ""} maximo={LIMITES.nota} marcador="Mandarle los planos" />}
      <BotonEnviar tipo="primario" texto="Anotar" pendiente="Anotando…" className="u-cliente-anotar-boton" />
    </FormularioConBorrador>
  );
}
