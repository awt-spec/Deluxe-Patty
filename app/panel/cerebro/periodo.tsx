"use client";

import { useSearchParams } from "next/navigation";
import { PERIODOS_CEREBRO, type PeriodoCerebro } from "@/lib/panel/cerebro-cifras";
import { Segmento } from "../ui/piezas";

/** 7 días, 30 días o este mes. Al cambiar se queda lo que ya se filtró en la lista. */
export function SegmentoPeriodo({ actual }: { actual: PeriodoCerebro }) {
  const direccion = useSearchParams();
  return (
    <Segmento
      etiqueta="Periodo"
      actual={actual}
      items={PERIODOS_CEREBRO.map((p) => {
        const q = new URLSearchParams(direccion);
        q.set("periodo", p.valor);
        q.delete("aviso");
        return { id: p.valor, nombre: p.nombre, href: `/panel/cerebro?${q}` };
      })}
    />
  );
}
