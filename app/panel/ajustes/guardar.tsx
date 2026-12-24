"use client";

import { usePathname } from "next/navigation";
import { use, useEffect, useRef, useState } from "react";
import { almacenSesion, leerAlmacen } from "@/lib/panel/almacen";
import { alLlegarLoGuardado, campoGuardable, claveBorrador, mismosValores, paraGuardar, validarBorrador, type Valores } from "@/lib/panel/borrador";
import { ContextoFormulario } from "../ui/formulario-contexto";
import "./ajustes.css";

// El pie de los formularios de Ajustes y de las guías: «Guardar» se enciende solo con cambios, «Descartar» vuelve a lo guardado
// y lo que quedó sin guardar sigue ahí al volver (a la pantalla, a ese paso de la guía o después de entrar otra vez).

type Control = HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement;

const marcable = (c: Control): c is HTMLInputElement => c instanceof HTMLInputElement && (c.type === "checkbox" || c.type === "radio");

function controles(form: HTMLFormElement): Control[] {
  return Array.from(form.elements).filter(
    (e): e is Control =>
      (e instanceof HTMLInputElement || e instanceof HTMLTextAreaElement || e instanceof HTMLSelectElement) &&
      campoGuardable({ name: e.name, type: e.type, disabled: e.disabled, sinBorrador: e.hasAttribute("data-sin-borrador") }),
  );
}

function leer(form: HTMLFormElement): Valores {
  const v: Valores = {};
  for (const c of controles(form)) {
    const lista = (v[c.name] ??= []);
    if (!marcable(c) || c.checked) lista.push(c.value);
  }
  return v;
}

/** Escribe en un campo como si lo hubiera hecho la persona: React y el formulario se enteran. */
export function escribirEnCampo(c: Control, valor: string) {
  const proto = c instanceof HTMLTextAreaElement ? HTMLTextAreaElement : c instanceof HTMLSelectElement ? HTMLSelectElement : HTMLInputElement;
  Object.getOwnPropertyDescriptor(proto.prototype, "value")?.set?.call(c, valor);
  c.dispatchEvent(new Event(c instanceof HTMLSelectElement ? "change" : "input", { bubbles: true }));
}

const avisarCambio = (form: HTMLFormElement) => void form.dispatchEvent(new Event("change", { bubbles: true }));

function poner(form: HTMLFormElement, v: Valores) {
  const vistos: Record<string, number> = {};
  for (const c of controles(form)) {
    const lista = v[c.name] ?? [];
    if (marcable(c)) {
      c.checked = lista.includes(c.value);
      continue;
    }
    const i = vistos[c.name] ?? 0;
    vistos[c.name] = i + 1;
    if (c.value !== (lista[i] ?? "")) escribirEnCampo(c, lista[i] ?? "");
  }
  avisarCambio(form);
}

function recordar(clave: string, v: Valores | null) {
  try {
    if (v) almacenSesion()?.setItem(clave, JSON.stringify(paraGuardar(v)));
    else almacenSesion()?.removeItem(clave);
  } catch {
    // Almacén lleno o bloqueado: el formulario funciona igual, solo no recuerda lo que quedó sin guardar.
  }
}

/** Va dentro de un <Formulario>, después de sus campos. */
export function PieGuardar({
  nombre,
  de,
  texto = "Guardar",
  alPoner,
}: {
  /** Con qué nombre se recuerda lo que quedó sin guardar: uno por formulario de la pantalla. */
  nombre: string;
  /** Lo que está guardado, en un texto. Cuando el servidor trae otro, ese pasa a ser el punto de partida. */
  de: string;
  texto?: string;
  /** Se llama antes de poner valores: para los formularios que agregan renglones (los temas, las zonas). */
  alPoner?: (v: Valores) => void;
}) {
  const pie = useRef<HTMLDivElement>(null);
  const boton = useRef<HTMLButtonElement>(null);
  const clave = claveBorrador(usePathname(), nombre);
  const { pendiente, error } = use(ContextoFormulario);
  const [cambiado, setCambiado] = useState(false);
  const partida = useRef<{ de: string; valores: Valores } | null>(null);
  /** Lo último que la persona dejó puesto y, mientras se guarda, lo que se mandó. */
  const vivo = useRef<Valores>({});
  const enviado = useRef<Valores | null>(null);
  const antesDePoner = useRef(alPoner);
  useEffect(() => {
    antesDePoner.current = alPoner;
  });

  useEffect(() => {
    const form = pie.current?.closest("form");
    if (!form) return;
    const revisar = () => {
      const v = leer(form);
      vivo.current = v;
      const distinto = !mismosValores(v, partida.current?.valores ?? v);
      setCambiado(distinto);
      recordar(clave, distinto ? v : null);
    };
    form.addEventListener("input", revisar);
    form.addEventListener("change", revisar);
    if (!partida.current) {
      vivo.current = leer(form);
      partida.current = { de, valores: vivo.current };
      const pendientes = leerAlmacen(almacenSesion(), clave, (x) => validarBorrador(x));
      if (pendientes) {
        antesDePoner.current?.(pendientes.v);
        poner(form, pendientes.v);
      }
    } else if (partida.current.de !== de) {
      partida.current.de = de;
      // Se deshizo: los campos ya muestran lo de antes. Si es que se terminó de guardar, sigue abajo.
      if (!enviado.current) {
        partida.current.valores = alLlegarLoGuardado({ antes: partida.current.valores, vivo: vivo.current, mostrado: leer(form) }).partida;
        avisarCambio(form);
      }
    }
    return () => {
      form.removeEventListener("input", revisar);
      form.removeEventListener("change", revisar);
    };
  }, [clave, de]);

  // Salió bien: lo guardado es el nuevo punto de partida, aunque el valor quede igual (solo se quitaron espacios). Lo que se cambió
  // mientras se guardaba se queda puesto, por guardar.
  useEffect(() => {
    const form = pie.current?.closest("form");
    if (!form || !partida.current) return;
    if (pendiente) {
      vivo.current = enviado.current = leer(form);
      return;
    }
    const antes = enviado.current;
    enviado.current = null;
    if (!antes || error) return;
    const mostrado = leer(form);
    const { partida: valores, suyo } = alLlegarLoGuardado({ antes, vivo: vivo.current, mostrado });
    partida.current.valores = valores;
    if (mismosValores(suyo, mostrado)) return avisarCambio(form);
    antesDePoner.current?.(suyo);
    poner(form, suyo);
  }, [pendiente, error]);

  const apagado = !cambiado || pendiente;
  return (
    <div ref={pie} className="u-ajustes-guardar">
      {/* Apagado con aria-disabled y no con `disabled`: así el foco no se pierde al guardar. */}
      <button ref={boton} type="submit" className="u-boton" data-tipo="primario" aria-disabled={apagado} aria-busy={pendiente} onClick={(e) => apagado && e.preventDefault()}>
        {pendiente ? "Guardando…" : texto}
      </button>
      {cambiado && !pendiente && (
        <button
          type="button"
          className="u-boton"
          data-tipo="liso"
          onClick={() => {
            const form = pie.current?.closest("form");
            if (!form || !partida.current) return;
            alPoner?.(partida.current.valores);
            poner(form, partida.current.valores);
            // Este botón desaparece: el foco pasa a su vecino y no salta al comienzo de la página.
            boton.current?.focus();
          }}
        >
          Descartar
        </button>
      )}
      <span className="u-ajustes-sin-guardar" role="status">
        {cambiado && !pendiente ? "Sin guardar" : ""}
      </span>
    </div>
  );
}
