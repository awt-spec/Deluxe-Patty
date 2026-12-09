"use client";

import { useEffect, useRef, useState } from "react";
import { useFormStatus } from "react-dom";

// Ajustes en el teléfono: las secciones de poco uso arrancan plegadas (la guía de Patty las abre sola: son <details>) y
// "Guardar cambios" solo aparece cuando hay algo cambiado. En computadora todo sigue abierto y el botón siempre está.

const TELEFONO = "(max-width: 899px)";

/** Cierra en el teléfono los `<details data-cerrado>` (el servidor los manda abiertos: sin JavaScript se ven completos). */
export function PlegarEnTelefono() {
  useEffect(() => {
    if (!window.matchMedia(TELEFONO).matches) return;
    document.querySelectorAll<HTMLDetailsElement>("details.aj-plegable[data-cerrado]").forEach((d) => d.removeAttribute("open"));
  }, []);
  return null;
}

type Campo = HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement;

/** ¿Algún campo del formulario se aparta de lo que la página trajo (su valor por omisión)? */
function hayCambios(form: HTMLFormElement): boolean {
  for (const e of Array.from(form.elements)) {
    if (!(e instanceof HTMLInputElement || e instanceof HTMLTextAreaElement || e instanceof HTMLSelectElement)) continue;
    const c: Campo = e;
    if (!c.name || c.disabled || (c instanceof HTMLInputElement && ["hidden", "submit", "button", "file", "password"].includes(c.type))) continue;
    if (c instanceof HTMLInputElement && (c.type === "checkbox" || c.type === "radio")) {
      if (c.checked !== c.defaultChecked) return true;
    } else if (c instanceof HTMLSelectElement) {
      if (Array.from(c.options).some((o) => o.selected !== o.defaultSelected)) return true;
    } else if (c.value !== c.defaultValue) return true;
  }
  return false;
}

/**
 * La barra de guardar. `data-cambios="no"` la esconde en el teléfono; sin JavaScript (o antes de cargar) no lleva el
 * atributo y se ve siempre. Va dentro del `<form>`.
 */
export function BarraGuardar({ children }: { children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [cambios, setCambios] = useState<boolean | null>(null);
  const { pending } = useFormStatus();

  useEffect(() => {
    const form = ref.current?.closest("form");
    if (!form) return;
    const revisar = () => setCambios(hayCambios(form));
    // Un momento después de montar, para que el borrador repuesto (ConservarBorrador) ya esté puesto.
    const t = setTimeout(revisar, 0);
    form.addEventListener("input", revisar);
    form.addEventListener("change", revisar);
    const alReiniciar = () => setTimeout(revisar, 0);
    form.addEventListener("reset", alReiniciar);
    return () => {
      clearTimeout(t);
      form.removeEventListener("reset", alReiniciar);
      form.removeEventListener("input", revisar);
      form.removeEventListener("change", revisar);
    };
  }, []);

  // Al terminar de guardar, la página trae los valores nuevos: se vuelve a mirar.
  useEffect(() => {
    if (pending) return;
    const form = ref.current?.closest("form");
    if (form) setTimeout(() => setCambios(hayCambios(form)), 50);
  }, [pending]);

  return (
    <div ref={ref} className="ajustes-guardar" data-cambios={cambios === null ? undefined : cambios || pending ? "si" : "no"}>
      {children}
    </div>
  );
}
