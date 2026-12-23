"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useRef } from "react";
import type { ListaCifra } from "@/lib/anuncios/pantalla";
import type { Etapa } from "@/lib/crm/perfil";
import { Hoja } from "../ui/hoja";
import { ChipEtapa, Fila, FotoRedonda, Lista } from "../ui/piezas";

export interface PersonaDeLista {
  id: string;
  nombre: string;
  telefono: string;
  etapa: Etapa;
  /** "Escribió el 12 de diciembre · Casa en Escazú". */
  detalle: string;
}

/**
 * La caja de las cifras y la lista de quienes forman la que se toque. La lista está abierta mientras la dirección lleve `?lista=`:
 * «Atrás» la cierra y, al volver de un cliente, sigue ahí. Abrirla no mueve la pantalla ni borra lo que se filtró en la tabla.
 */
export function CifrasDelMes({ quienes, children }: { quienes: { lista: ListaCifra; titulo: string; personas: PersonaDeLista[] } | null; children: React.ReactNode }) {
  const router = useRouter();
  const enLaDireccion = useSearchParams().get("lista");
  const abierta = quienes?.lista === enLaDireccion ? quienes : null;
  /** Se abrió con un toque: cerrarla es volver atrás, para que el siguiente «Atrás» no se quede aquí. */
  const tocada = useRef(false);

  const abrir = (e: React.MouseEvent) => {
    const enlace = (e.target as HTMLElement).closest<HTMLAnchorElement>("a.u-cifra");
    const lista = enlace && new URL(enlace.href).searchParams.get("lista");
    if (!lista || e.metaKey || e.ctrlKey || e.shiftKey) return;
    e.preventDefault();
    const u = new URL(window.location.href);
    u.searchParams.set("lista", lista);
    tocada.current = true;
    router.push(u.pathname + u.search, { scroll: false });
  };

  const cerrar = useCallback(() => {
    const u = new URL(window.location.href);
    if (!u.searchParams.has("lista")) return;
    if (tocada.current) {
      tocada.current = false;
      router.back();
      return;
    }
    u.searchParams.delete("lista");
    // Con null, el panel se entera de la dirección nueva sin volver a pedir la pantalla.
    window.history.replaceState(null, "", u);
  }, [router]);

  return (
    <>
      <div className="u-anuncios-cifras" onClickCapture={abrir}>
        {children}
      </div>
      <Hoja abierta={abierta !== null} alCerrar={cerrar} titulo={abierta?.titulo ?? "Lista"}>
        {abierta?.personas.length ? (
          <div className="u-anuncios-personas">
            <Lista etiqueta={abierta.titulo}>
              {abierta.personas.map((p) => (
                <Fila
                  key={p.id}
                  href={`/panel/clientes/${p.id}`}
                  izquierda={<FotoRedonda nombre={p.nombre} telefono={p.telefono} />}
                  titulo={p.nombre}
                  detalle={p.detalle}
                  derecha={<ChipEtapa etapa={p.etapa} />}
                />
              ))}
            </Lista>
          </div>
        ) : (
          <p className="u-anuncios-hoja u-suave">Nadie en estos 30 días.</p>
        )}
      </Hoja>
    </>
  );
}
