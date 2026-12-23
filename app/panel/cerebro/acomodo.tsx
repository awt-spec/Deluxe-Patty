"use client";

import { useEffect, useRef, useState } from "react";
import { Columna, Rejilla } from "../ui/piezas";

type Pieza = "tablero" | "preguntas" | "dias" | "lado" | "completa" | "ultimos";

/**
 * El orden del Resumen: con preguntas para contestar, van de primero; sin preguntas ni mensajes, lo que le falta a la asistente. Se
 * decide al abrir y al cambiar de periodo: contestar la última pregunta no mueve lo que se está viendo.
 */
export function Acomodo({ periodo, hay, hubo, piezas: p }: { periodo: string; /** Quedan preguntas por contestar. */ hay: boolean; /** Algo pasó en el periodo. */ hubo: boolean; piezas: Record<Pieza, React.ReactNode> }) {
  const caja = useRef<HTMLDivElement>(null);
  const [al, setAl] = useState({ periodo, hay, hubo });
  if (al.periodo !== periodo) setAl({ periodo, hay, hubo });

  // Se contestó la última: el botón que tenía el foco ya no está, y pasa a lo que se puede hacer ahí.
  const habia = useRef(hay);
  useEffect(() => {
    if (habia.current && !hay) caja.current?.querySelector<HTMLElement>("#preguntas a[href]")?.focus({ preventScroll: true });
    habia.current = hay;
  }, [hay]);

  const orden = al.hay ? "preguntas" : al.hubo ? "hubo" : "quieta";
  return (
    <div className="u-cerebro-resumen" data-orden={orden} ref={caja}>
      {p.tablero}
      <Rejilla columnas="ancha" className="u-cerebro-columnas">
        <Columna>
          {orden === "quieta" ? p.completa : p.preguntas}
          {p.dias}
          {orden === "hubo" && p.completa}
        </Columna>
        <Columna>
          {p.lado}
          {orden === "quieta" && p.preguntas}
          {orden === "preguntas" && p.completa}
        </Columna>
      </Rejilla>
      {p.ultimos}
    </div>
  );
}
