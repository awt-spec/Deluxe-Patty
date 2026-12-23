"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { IconoChats, IconoDocumento, IconoLapiz } from "../../iconos";

export type ModoAlta = "contar" | "pegar" | "llenar";

const RUTA = "/panel/propiedades/nueva";
const ENTRADAS = [
  { modo: "contar", nombre: "Contarla", detalle: "Con tus palabras o con la voz", href: RUTA, Icono: IconoChats, dataPatty: "casa-nueva-contar" },
  { modo: "pegar", nombre: "Pegar un texto", detalle: "De un anuncio o un mensaje", href: `${RUTA}?modo=texto`, Icono: IconoDocumento, dataPatty: "casa-nueva-pegar-texto" },
  { modo: "llenar", nombre: "Llenar la ficha", detalle: "Dato por dato", href: `${RUTA}?formulario=1`, Icono: IconoLapiz, dataPatty: "casa-nueva-llenar" },
] as const;

/** De qué forma la está agregando, según la dirección. */
export function useModo(): ModoAlta {
  const q = useSearchParams();
  return q.get("formulario") === "1" ? "llenar" : q.get("modo") === "texto" ? "pegar" : "contar";
}

/** Pasa a otra forma sin volver a pedir la pantalla (lo escrito ya está en este navegador): es inmediato y sirve sin conexión. */
export function pasarA(modo: ModoAlta) {
  const { href } = ENTRADAS.find((e) => e.modo === modo)!;
  if (`${window.location.pathname}${window.location.search}` !== href) window.history.pushState(null, "", href);
}

/** Las tres formas de agregar una casa, siempre a la vista. */
export function Entradas() {
  const actual = useModo();
  return (
    <nav className="u-casanueva-entradas" aria-label="Cómo agregarla">
      {ENTRADAS.map(({ modo, nombre, detalle, href, Icono, dataPatty }) => (
        <Link
          key={modo}
          href={href}
          prefetch={false}
          className="u-casanueva-forma"
          aria-current={modo === actual ? "page" : undefined}
          onNavigate={(e) => {
            e.preventDefault();
            pasarA(modo);
          }}
          data-patty={dataPatty}
        >
          <span className="u-casanueva-forma-icono" aria-hidden>
            <Icono tamano={18} />
          </span>
          <span className="u-casanueva-forma-texto">
            <span className="u-casanueva-forma-nombre">{nombre}</span>
            <span className="u-casanueva-forma-detalle">{detalle}</span>
          </span>
        </Link>
      ))}
    </nav>
  );
}
