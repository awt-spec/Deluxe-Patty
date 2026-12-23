import type { TextoDeAnuncio } from "@/lib/anuncios/datos";
import { cuandoVence, direccionDe } from "@/lib/anuncios/pantalla";
import type { RendimientoAnuncio } from "@/lib/anuncios/rendimiento";
import { montoExacto, type Montos } from "@/lib/crm/dinero";
import { IconoCamara, IconoCasa } from "../iconos";
import { Miniatura } from "../miniatura";
import type { AnuncioAbierto } from "./ventanas";

// Las piezas que comparten la lista, la página de cada anuncio y la guía. Sirven en el servidor.

/** Lo que necesitan los botones y las ventanas de un anuncio. */
export const paraAbrir = (a: RendimientoAnuncio): AnuncioAbierto => ({ id: a.id, nombre: a.nombre, url: direccionDe(a), vence_en: a.vence_en, casa: a.casa?.id ?? null });

export function FotoCasa({ foto, ancho = 120 }: { foto: string | null; ancho?: 120 | 240 }) {
  return (
    <span className="u-anuncios-foto" aria-hidden>
      {foto ? <Miniatura src={foto} ancho={ancho} loading="lazy" /> : <IconoCasa tamano={20} />}
    </span>
  );
}

/** Las fotos numeradas como van en Encuentra24. */
export function OrdenDeFotos({ fotos }: { fotos: TextoDeAnuncio["fotos"] }) {
  return (
    <ol className="u-anuncios-fotos" aria-label="Orden de las fotos">
      {fotos.map((f, i) => (
        <li key={`${f.numero}-${i}`} className="u-anuncios-foto-orden">
          <span className="u-anuncios-foto-caja">
            {f.url ? <Miniatura src={f.url} ancho={240} loading="lazy" /> : <IconoCamara tamano={20} />}
            <b className="u-anuncios-numero">{i + 1}</b>
          </span>
          {f.url ? f.muestra : `${f.muestra} (esa foto ya no está)`}
        </li>
      ))}
    </ol>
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
