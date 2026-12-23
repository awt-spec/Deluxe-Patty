"use client";

import { useRouter } from "next/navigation";
import { useCallback, useState } from "react";
import type { Etapa } from "@/lib/crm/perfil";
import { Hoja } from "../ui/hoja";
import { ChipEtapa, Fila, FotoRedonda, Lista } from "../ui/piezas";

/** La caja de las cifras: las que abren una lista (`?lista=`) lo hacen sin mover la pantalla y sin perder lo que se buscó en la tabla. */
export function CifrasDelMes({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  return (
    <div
      className="u-anuncios-cifras"
      onClickCapture={(e) => {
        const enlace = (e.target as HTMLElement).closest<HTMLAnchorElement>("a.u-cifra");
        const lista = enlace && new URL(enlace.href).searchParams.get("lista");
        if (!lista || e.metaKey || e.ctrlKey || e.shiftKey) return;
        e.preventDefault();
        const u = new URL(window.location.href);
        u.searchParams.set("lista", lista);
        router.push(u.pathname + u.search, { scroll: false });
      }}
    >
      {children}
    </div>
  );
}

export interface PersonaDeLista {
  id: string;
  nombre: string;
  telefono: string;
  etapa: Etapa;
  /** "Escribió el 12 de diciembre · Casa en Escazú". */
  detalle: string;
}

/** Quiénes son los de una cifra. Está abierta mientras la dirección lleve `?lista=`: al volver con «Atrás» desde un cliente, sigue ahí. */
export function HojaPersonas({ titulo, personas }: { titulo: string; personas: PersonaDeLista[] }) {
  const router = useRouter();
  const [abierta, setAbierta] = useState(true);
  const cerrar = useCallback(() => {
    if (!abierta) return;
    setAbierta(false);
    const u = new URL(window.location.href);
    if (!u.searchParams.has("lista")) return;
    u.searchParams.delete("lista");
    router.replace(u.pathname + u.search, { scroll: false });
  }, [abierta, router]);
  return (
    <Hoja abierta={abierta} alCerrar={cerrar} titulo={titulo}>
      {personas.length ? (
        <div className="u-anuncios-personas">
          <Lista etiqueta={titulo}>
            {personas.map((p) => (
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
  );
}
