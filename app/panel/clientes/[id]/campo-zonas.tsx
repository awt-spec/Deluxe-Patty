"use client";

import { useId, useRef, useState } from "react";
import { normalizarZona, ZONAS_CONOCIDAS } from "@/lib/agenda/zonas";
import { MAXIMO_ZONAS } from "@/lib/crm/busca";
import { IconoCerrar } from "../../iconos";
import "./campo-zonas.css";

/** Varias zonas: cada una queda como una ficha que se quita. Lo que se deje escrito sin elegir también se manda. */
export function CampoZonas({ valor }: { valor: string[] }) {
  const id = useId();
  const [zonas, setZonas] = useState(valor);
  const caja = useRef<HTMLInputElement>(null);
  const llena = zonas.length >= MAXIMO_ZONAS;
  const poner = (escrito: string) => {
    const nuevas = escrito.split(",").map(normalizarZona).filter(Boolean);
    setZonas((antes) => [...new Set([...antes, ...nuevas])].slice(0, MAXIMO_ZONAS));
    if (caja.current) caja.current.value = "";
  };
  const quitar = (zona: string) => {
    setZonas((antes) => antes.filter((z) => z !== zona));
    caja.current?.focus();
  };
  return (
    <div className="u-campo">
      <label htmlFor={id} className="u-oculto">
        Agregar una zona
      </label>
      {zonas.length > 0 && (
        <span className="u-fichas-todas">
          {zonas.map((z) => (
            <button key={z} type="button" className="u-cliente-zona" onClick={() => quitar(z)}>
              {z}
              <IconoCerrar tamano={15} />
              <span className="u-oculto">Quitar</span>
              <input type="hidden" name="zonas" value={z} />
            </button>
          ))}
        </span>
      )}
      <input
        ref={caja}
        id={id}
        name="zonas"
        type="text"
        className="u-entrada"
        list={`${id}-lista`}
        autoComplete="off"
        placeholder={zonas.length ? "Otra zona" : "Escazú"}
        disabled={llena}
        aria-describedby={`${id}-ayuda`}
        onChange={(e) => {
          // Al elegirla de la lista (Safari no dice cómo cambió), o con una coma, ya queda puesta.
          const como = (e.nativeEvent as InputEvent).inputType;
          if (e.target.value.includes(",") || !como || como === "insertReplacementText") poner(e.target.value);
        }}
        onKeyDown={(e) => {
          if (e.key !== "Enter" || !e.currentTarget.value.trim()) return;
          e.preventDefault();
          poner(e.currentTarget.value);
        }}
      />
      <p className="u-campo-ayuda" id={`${id}-ayuda`}>
        {llena ? `Son las ${MAXIMO_ZONAS} que caben.` : "Escribe una y elígela. Pueden ser varias."}
      </p>
      <datalist id={`${id}-lista`}>
        {ZONAS_CONOCIDAS.map((z) => (
          <option key={z} value={z} />
        ))}
      </datalist>
    </div>
  );
}
