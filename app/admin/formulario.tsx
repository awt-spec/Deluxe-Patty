"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { AvisoResultado } from "./aviso";

// Formularios de /admin que cuidan lo escrito y lo que se quita.
// - FormularioAdmin: si un dato no sirve, lo escrito se queda como estaba, se dice por qué y el cursor va a ese campo (la
//   acción devuelve `Falla`; si sale bien, lleva a la página con el aviso). Un segundo toque no lo manda dos veces.
// - Confirmar: el botón de quitar pregunta ahí mismo antes de mandar el formulario.

export type Falla = { error: string; campo?: string };

export function FormularioAdmin({ accion, className, children }: { accion: (datos: FormData) => Promise<Falla | void>; className?: string; children: React.ReactNode }) {
  const [trabajando, iniciar] = useTransition();
  const [falla, setFalla] = useState<{ motivo: string; vez: number } | null>(null);
  const form = useRef<HTMLFormElement>(null);
  return (
    <form
      ref={form}
      className={className}
      aria-busy={trabajando || undefined}
      onSubmit={(e) => {
        e.preventDefault();
        if (trabajando) return;
        const datos = new FormData(e.currentTarget, (e.nativeEvent as SubmitEvent).submitter);
        iniciar(async () => {
          const r = await accion(datos);
          if (!r) return;
          setFalla((antes) => ({ motivo: r.error, vez: (antes?.vez ?? 0) + 1 }));
          const campo = r.campo ? form.current?.elements.namedItem(r.campo) : null;
          if (campo instanceof HTMLElement) campo.focus();
        });
      }}
    >
      {children}
      {falla && <AvisoResultado key={falla.vez} m={falla.motivo} ok={false} />}
    </form>
  );
}

/** Va dentro del <form> que quita algo: pregunta y solo «Sí» lo manda. El foco pasa a «No», que es lo que no rompe nada. */
export function Confirmar({
  children,
  pregunta,
  si = "Sí, quitar",
  className,
  etiqueta,
  descripcion,
  apagado,
}: {
  children: React.ReactNode;
  pregunta: string;
  si?: string;
  className: string;
  etiqueta?: string;
  descripcion?: string;
  apagado?: boolean;
}) {
  const [abierto, setAbierto] = useState(false);
  const no = useRef<HTMLButtonElement>(null);
  const abrir = useRef<HTMLButtonElement>(null);
  const antes = useRef(false);
  useEffect(() => {
    if (abierto) no.current?.focus();
    else if (antes.current) abrir.current?.focus();
    antes.current = abierto;
  }, [abierto]);

  if (!abierto) {
    return (
      <button ref={abrir} type="button" className={className} aria-label={etiqueta} aria-describedby={descripcion} disabled={apagado} onClick={() => setAbierto(true)}>
        {children}
      </button>
    );
  }
  return (
    <span className="ad-confirmar" role="group" aria-label={pregunta} onKeyDown={(e) => e.key === "Escape" && setAbierto(false)}>
      <span>{pregunta}</span>
      <button type="submit" className="ad-boton chico peligro">
        {si}
      </button>
      <button ref={no} type="button" className="ad-boton chico" onClick={() => setAbierto(false)}>
        No
      </button>
    </span>
  );
}
