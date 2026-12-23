"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import type { Conversacion } from "@/lib/panel/patty-conversaciones";
import type { ParteDeHoy } from "@/lib/panel/patty-hoy";
import { pantallaDe } from "@/lib/panel/patty-pantalla";
import { IconoFlecha } from "./iconos";
import { HerramientasPatty, type AccionMenu } from "./patty-menu";

// Lo que se ve al abrir a la asistente sin una conversación: lo de hoy (lo arma el código, sin IA), qué preguntar en esta
// pantalla, las conversaciones de antes y las herramientas.

/** Lee lo de hoy al abrir y cada vez que se vuelve a ver; mientras llega lo nuevo deja lo que había. */
function useHoy(visible: boolean): { partes: ParteDeHoy[] | null; fallo: boolean } {
  const [hoy, setHoy] = useState<{ partes: ParteDeHoy[] | null; fallo: boolean }>({ partes: null, fallo: false });
  useEffect(() => {
    if (!visible) return;
    const corte = new AbortController();
    fetch("/panel/patty/hoy", { redirect: "manual", signal: corte.signal })
      .then(async (r) => (r.ok ? ((await r.json()) as { partes: ParteDeHoy[] }).partes : null))
      .catch((e: unknown) => {
        // Se cerró antes de que llegara: no es una falla.
        if ((e as Error)?.name === "AbortError") return undefined;
        return null;
      })
      .then((partes) => {
        if (partes !== undefined && !corte.signal.aborted) setHoy({ partes, fallo: partes === null });
      });
    return () => corte.abort();
  }, [visible]);
  return hoy;
}

/** De quién o de qué es la ficha abierta: lo que dice su título (sin las etiquetas que lleve adentro). */
function useTituloDeLaFicha(ruta: string, buscar: boolean): string | null {
  const [visto, setVisto] = useState<{ ruta: string; titulo: string } | null>(null);
  useEffect(() => {
    if (!buscar) return;
    let quedan = 20;
    // La pantalla puede estar cargando todavía.
    const reloj = setInterval(() => {
      const h1 = document.querySelector("#contenido h1");
      const titulo = [...(h1?.childNodes ?? [])]
        .filter((n) => n.nodeType === Node.TEXT_NODE)
        .map((n) => n.textContent ?? "")
        .join(" ")
        .replace(/\s+/g, " ")
        .trim();
      if (titulo) setVisto({ ruta, titulo: titulo.slice(0, 80) });
      if (titulo || --quedan === 0) clearInterval(reloj);
    }, 250);
    return () => clearInterval(reloj);
  }, [ruta, buscar]);
  return visto?.ruta === ruta ? visto.titulo : null;
}

export function BienvenidaPatty({
  lista,
  visible,
  apagadas,
  alPreguntar,
  alElegir,
  alAbrir,
  alVerLista,
}: {
  lista: Conversacion[];
  visible: boolean;
  apagadas: boolean;
  alPreguntar: (texto: string) => void;
  alElegir: (accion: AccionMenu) => void;
  alAbrir: (id: string) => void;
  /** Sin esto (la lista ya está a la izquierda) no se ofrece seguir una anterior. */
  alVerLista?: () => void;
}) {
  const ruta = usePathname();
  const pantalla = pantallaDe(ruta);
  const { partes, fallo } = useHoy(visible);
  const titulo = useTituloDeLaFicha(ruta, visible && pantalla.ficha);
  const ultima = lista[0];
  return (
    <div className="u-patty-bienvenida u-patty-ancho">
      <section className="u-patty-bloque" aria-label="Hoy">
        <h2 className="u-patty-saludo">¿En qué te ayudo?</h2>
        <div className="u-patty-hoy">
          {partes === null && !fallo && (
            <>
              <span className="u-hueso" />
              <span className="u-hueso" />
              <span className="u-oculto">Leyendo lo de hoy…</span>
            </>
          )}
          {fallo && (
            <span className="u-suave">
              No pude leer lo de hoy.{" "}
              <Link href="/panel" className="u-enlace">
                Míralo en Inicio
              </Link>
            </span>
          )}
          {partes?.length === 0 && <span className="u-suave">Hoy no tienes nada pendiente.</span>}
          {partes?.map((p) => (
            <Link key={p.texto} href={p.href} className="u-patty-hoy-parte" data-urgente={p.urgente ? "si" : undefined}>
              {p.texto}
            </Link>
          ))}
        </div>
      </section>

      <section className="u-patty-bloque" aria-label="Pregúntame">
        <h3 className="u-patty-bloque-titulo">{titulo ? `Sobre ${titulo}` : pantalla.donde ? `En ${pantalla.donde}` : "Pregúntame"}</h3>
        <ul className="u-patty-sugeridas">
          {pantalla.sugerencias.map((s) => (
            <li key={s} className="u-patty-sugeridas-una">
              <button type="button" className="u-patty-sugerida" disabled={apagadas} onClick={() => alPreguntar(s)}>
                {s}
                <IconoFlecha tamano={16} />
              </button>
            </li>
          ))}
        </ul>
        {alVerLista && ultima && (
          <p className="u-patty-seguir">
            <button type="button" className="u-enlace" onClick={() => alAbrir(ultima.id)}>
              Seguir con «{ultima.titulo}»
            </button>
            {lista.length > 1 && (
              <button type="button" className="u-enlace" onClick={alVerLista}>
                Ver las anteriores ({lista.length})
              </button>
            )}
          </p>
        )}
      </section>

      <HerramientasPatty alElegir={alElegir} apagadas={apagadas} />
    </div>
  );
}
