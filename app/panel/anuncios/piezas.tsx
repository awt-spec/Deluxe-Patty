import { cuandoVence, direccionDe } from "@/lib/anuncios/pantalla";
import type { RendimientoAnuncio } from "@/lib/anuncios/rendimiento";
import { montoExacto, type Montos } from "@/lib/crm/dinero";
import { IconoCasa } from "../iconos";
import { Miniatura } from "../miniatura";
import type { AnuncioAbierto } from "./ventanas";

// Las piezas que comparten la lista, la página de cada anuncio y la guía. Sirven en el servidor.

/** Lo que necesitan los botones y las ventanas de un anuncio. */
export const paraAbrir = (a: RendimientoAnuncio): AnuncioAbierto => ({ id: a.id, nombre: a.nombre, url: direccionDe(a), vence_en: a.vence_en, casa: a.casa?.id ?? null });

export function FotoCasa({ foto }: { foto: string | null }) {
  return (
    <span className="u-anuncios-foto" aria-hidden>
      {foto ? <Miniatura src={foto} ancho={120} loading="lazy" /> : <IconoCasa tamano={20} />}
    </span>
  );
}

/** Cuándo vence, en ámbar si falta poco y en rojo si ya pasó. */
export function Vence({ a }: { a: Pick<RendimientoAnuncio, "estado" | "vigencia"> }) {
  const { texto, tono } = cuandoVence(a);
  return (
    <span className="u-anuncios-vence" data-tono={tono ?? undefined}>
      {texto}
    </span>
  );
}

/** Un renglón por moneda: dólares y colones nunca se suman. */
export function Comision({ monto }: { monto: Montos }) {
  return (["USD", "CRC"] as const)
    .filter((m) => monto[m] > 0)
    .map((m) => (
      <span key={m} className="u-anuncios-monto">
        {montoExacto(monto[m], m)}
      </span>
    ));
}
