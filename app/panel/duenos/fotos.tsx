"use client";

import { useState } from "react";
import { IconoCasa } from "../iconos";

// Las fotos del anuncio van directo de Encuentra24 al navegador (el servidor nunca las pide) y sin decir de qué página vienen. La que
// no carga se quita; sin ninguna queda el dibujo de una casa. Las direcciones ya llegan revisadas (lib/encuentra24/senales.ts).

function FotoE24({ url, alt, alFallar, pronto = false }: { url: string; alt: string; alFallar: () => void; pronto?: boolean }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element -- foto de afuera (Encuentra24): no pasa por el optimizador ni por el servidor
    <img src={url} alt={alt} loading={pronto ? "eager" : "lazy"} decoding="async" referrerPolicy="no-referrer" onError={alFallar} />
  );
}

/** Las que cargan, y con qué se quita la que no. */
function useBuenas(fotos: string[]) {
  const [malas, setMalas] = useState<string[]>([]);
  return { buenas: fotos.filter((f) => !malas.includes(f)), quitar: (u: string) => () => setMalas((x) => (x.includes(u) ? x : [...x, u])) };
}

/** La foto chica de una fila; al lado siempre va el título, así que no hace falta leerla. */
export function FotoDueno({ fotos }: { fotos: string[] }) {
  const { buenas, quitar } = useBuenas(fotos);
  const [primera] = buenas;
  return <span className="u-duenos-foto">{primera ? <FotoE24 key={primera} url={primera} alt="" alFallar={quitar(primera)} /> : <IconoCasa tamano={22} />}</span>;
}

/** Las fotos de la ficha: una grande y las demás para tocar. */
export function FotosDueno({ fotos, titulo }: { fotos: string[]; titulo: string }) {
  const { buenas, quitar } = useBuenas(fotos);
  const [elegida, setElegida] = useState<string | null>(null);
  const grande = buenas.find((f) => f === elegida) ?? buenas[0];
  if (!grande)
    return (
      <p className="u-duenos-sin-fotos">
        <IconoCasa tamano={30} />
        {fotos.length ? "Encuentra24 no dejó mostrar las fotos aquí: míralas en el anuncio." : "Este anuncio no trajo fotos: míralas en Encuentra24."}
      </p>
    );
  return (
    <div className="u-duenos-fotos">
      <div className="u-duenos-foto-grande">
        <FotoE24 key={grande} url={grande} alt={`Foto del anuncio: ${titulo}`} alFallar={quitar(grande)} pronto />
      </div>
      {buenas.length > 1 && (
        <ul className="u-duenos-fotos-tira" aria-label="Las fotos del anuncio">
          {buenas.map((u, i) => (
            <li key={u} className="u-duenos-fotos-una">
              <button type="button" className="u-duenos-foto-boton" onClick={() => setElegida(u)} aria-pressed={u === grande} aria-label={`Ver la foto ${i + 1} de ${buenas.length}`}>
                <FotoE24 url={u} alt="" alFallar={quitar(u)} />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export interface MarcaTarjeta {
  nombre: string;
  logo: string | null;
  colores: { principal: string; profundo: string; base: string };
}

/** Cómo se vería su casa publicada por el corredor, para enseñársela al dueño. Es HTML sobre la foto: ni se descarga ni se publica. */
export function InstagramDueno({ foto, marca, precio, lugar, alquiler }: { foto: string; marca: MarcaTarjeta; precio: string | null; lugar: string | null; alquiler: boolean }) {
  const [falla, setFalla] = useState(false);
  if (falla) return <p className="u-suave">Encuentra24 no dejó usar la foto aquí, así que no pude armar la vista.</p>;
  return (
    <figure className="u-duenos-insta" style={{ "--marca": marca.colores.principal, "--marca-profundo": marca.colores.profundo, "--marca-base": marca.colores.base } as React.CSSProperties}>
      <div className="u-duenos-insta-post">
        <div className="u-duenos-insta-cabeza">
          <span className="u-duenos-insta-logo" aria-hidden>
            {marca.logo ? (
              // eslint-disable-next-line @next/next/no-img-element -- logo del corredor (ruta propia o https), de tamaño fijo
              <img src={marca.logo} alt="" />
            ) : (
              marca.nombre.slice(0, 1)
            )}
          </span>
          <strong className="u-corto">{marca.nombre}</strong>
        </div>
        <div className="u-duenos-insta-foto">
          <FotoE24 url={foto} alt="La casa del anuncio, como se vería publicada" alFallar={() => setFalla(true)} />
          <span className="u-duenos-insta-sello">Ilustrativo</span>
          <div className="u-duenos-insta-banda">
            {precio && <strong>{precio}</strong>}
            <span>{[alquiler ? "En alquiler" : "En venta", lugar].filter(Boolean).join(" · ")}</span>
            <em>{marca.nombre}</em>
          </div>
        </div>
      </div>
      <figcaption className="u-suave u-chico">Ilustrativo, para enseñárselo al dueño. No se publica.</figcaption>
    </figure>
  );
}
