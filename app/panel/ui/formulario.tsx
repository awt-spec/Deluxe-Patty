"use client";

import Link from "next/link";
import { unstable_rethrow, useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { clasificarFalla, mensajeDeFalla } from "@/lib/panel/fallas";
import { aFormulario, mismosDatos, type Resultado } from "@/lib/panel/resultado";
import { avisar } from "./aviso-flotante";
import { Dialogo } from "./dialogo";
import { ContextoFormulario, type EstadoFormularioU } from "./formulario-contexto";

// El formulario del panel: manda la acción sin salir de donde se está. Si falla, no se pierde nada de lo escrito y el motivo sale
// al lado del campo (y se lleva la vista ahí); si sale bien, un aviso flotante, con "Deshacer" si la acción lo permite.
// La acción contesta con `bien()` o `mal()` (lib/panel/resultado.ts); las viejas, que redirigen, también funcionan.

type Accion = (f: FormData) => Promise<Resultado | void>;

export interface Confirmacion {
  titulo: string;
  texto?: React.ReactNode;
  boton: string;
  tono?: "peligro";
}

/** Lo más que «Deshacer» espera a la página (en un teléfono lento tarda unos segundos). */
const ESPERA_MS = 10_000;

/**
 * Espera a que la página traiga lo recién guardado. Si «Deshacer» le ganara, para React el valor nunca habría cambiado y el campo se
 * quedaría con lo escrito. Si el formulario ya se cerró, no espera.
 */
function usePaginaAlDia(pendiente: boolean) {
  /** Los que esperan mientras viene la página; null, si no viene nada. */
  const esperan = useRef<(() => void)[] | null>(null);
  useEffect(() => {
    if (!pendiente) return;
    esperan.current = [];
    return () => {
      const lista = esperan.current;
      esperan.current = null;
      lista?.forEach((seguir) => seguir());
    };
  }, [pendiente]);
  return () =>
    new Promise<void>((seguir) => {
      if (!esperan.current) return seguir();
      esperan.current.push(seguir);
      setTimeout(seguir, ESPERA_MS);
    });
}

/** El nombre con que se manda ese control. El de elegir escribiendo lo lleva en un campo oculto, vecino del que se ve. */
const nombreDe = (c: EventTarget) =>
  c instanceof HTMLElement ? c.getAttribute("name") || c.closest(".u-campo")?.querySelector("input[type='hidden']")?.getAttribute("name") : null;

/** Vuelve a poner en el formulario lo que se había escrito; con `cuales`, solo en esos campos. */
function reponer(form: HTMLFormElement, f: FormData, cuales?: Set<string>) {
  const van = new Map<string, number>();
  for (const c of form.elements) {
    if (!(c instanceof HTMLInputElement || c instanceof HTMLTextAreaElement || c instanceof HTMLSelectElement) || !c.name || c.disabled) continue;
    if (cuales && (c.type === "hidden" || !cuales.has(c.name))) continue;
    const suyos = f.getAll(c.name);
    if (c.type === "radio" || c.type === "checkbox") {
      if (c instanceof HTMLInputElement) c.checked = suyos.includes(c.value);
      continue;
    }
    const i = van.get(c.name) ?? 0;
    van.set(c.name, i + 1);
    const valor = suyos[i];
    if (typeof valor === "string") c.value = valor;
  }
}

/** Vacía lo que ya se guardó. Lo que se escribió mientras tanto es otra cosa: se queda. */
function vaciar(form: HTMLFormElement, guardado: FormData) {
  const hay = new FormData(form);
  form.reset();
  const igual = (k: string) => JSON.stringify(hay.getAll(k)) === JSON.stringify(guardado.getAll(k));
  reponer(form, hay, new Set([...hay.keys()].filter((k) => !igual(k))));
}

export function Formulario({
  accion,
  alDeshacer,
  alListo,
  limpiar = false,
  confirmar,
  className,
  etiqueta,
  id,
  dataPatty,
  children,
}: {
  accion: Accion;
  /** Recibe lo que la acción devolvió en `deshacer`. */
  alDeshacer?: Accion;
  alListo?: () => void;
  /** Vaciar el formulario al guardar (los de agregar o anotar). */
  limpiar?: boolean;
  /** Pregunta antes de mandar; con una función, solo si hace falta según lo escrito. */
  confirmar?: Confirmacion | ((f: FormData) => Confirmacion | null);
  className?: string;
  etiqueta?: string;
  id?: string;
  dataPatty?: string;
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLFormElement>(null);
  const router = useRouter();
  const ocupado = useRef(false);
  /** Con el que se mandó: su nombre y su valor también van. */
  const boton = useRef<HTMLElement | null>(null);
  const [pendiente, empezar] = useTransition();
  const paginaAlDia = usePaginaAlDia(pendiente);
  const [datos, setDatos] = useState<FormData | null>(null);
  const [error, setError] = useState<EstadoFormularioU["error"]>(null);
  const [corrigiendo, setCorrigiendo] = useState(false);
  const [pregunta, setPregunta] = useState<{ c: Confirmacion; f: FormData } | null>(null);
  /** Lo que se mandó antes de que la página terminara de cargar. */
  const [repetido, setRepetido] = useState<FormData | null>(null);

  const mandar = (f: FormData) => {
    if (ocupado.current) return;
    if (navigator.onLine === false) {
      setError({ texto: "No hay conexión. Lo que escribiste sigue aquí: vuelve a intentarlo." });
      return;
    }
    ocupado.current = true;
    setError(null);
    setCorrigiendo(false);
    // Una copia: hay acciones que acomodan lo escrito antes de mandarlo («372 mil» → 372000), y con eso el «sí» de una duda ya no
    // parecía el mismo formulario y se volvía a preguntar.
    const escrito = new FormData();
    for (const [k, v] of f) escrito.append(k, v);
    setDatos(escrito);
    empezar(async () => {
      try {
        const r = await accion(f);
        if (r && !r.ok) {
          // Si ese campo no está en la pantalla, el motivo va al pie: que nunca falle en silencio.
          const esta = !!r.campo && !!ref.current?.elements.namedItem(r.campo);
          setError({ texto: r.error, campo: esta ? r.campo : undefined, seguir: r.seguir, enlace: r.enlace });
          // Si la página nueva se lleva este formulario (esa visita ya se canceló en otra parte), el motivo no se va con él.
          void paginaAlDia().then(() => {
            if (!ref.current) avisar({ texto: r.error, tono: "mal" });
          });
          return;
        }
        if (limpiar && ref.current) vaciar(ref.current, escrito);
        if (r?.aviso) {
          const vuelta = r.deshacer;
          avisar({ texto: r.aviso, deshacer: vuelta && alDeshacer ? () => paginaAlDia().then(() => alDeshacer(aFormulario(vuelta))) : undefined });
        }
        alListo?.();
        if (r?.ir) router.push(r.ir);
      } catch (e) {
        // Una redirección o la sesión vencida siguen su camino.
        unstable_rethrow(e);
        setError(
          clasificarFalla(e) === "vieja"
            ? { texto: `${mensajeDeFalla("vieja")} Si escribiste algo largo, cópialo antes.`, recargar: true }
            : { texto: "No se pudo guardar. Lo que escribiste sigue aquí: vuelve a intentarlo." },
        );
      } finally {
        ocupado.current = false;
      }
    });
  };

  /** Pregunta si hace falta y, si no, manda. */
  const pedir = (f: FormData) => {
    const c = typeof confirmar === "function" ? confirmar(f) : confirmar;
    if (c) setPregunta({ c, f });
    else mandar(f);
  };

  /** «Moverla igual»: lo mismo, ya con el sí. Si después de la duda se cambió un campo, se manda lo nuevo y se vuelve a revisar. */
  const seguir = () => {
    const form = ref.current;
    const estaElBoton = !boton.current || boton.current.isConnected;
    const f = form && estaElBoton ? new FormData(form, boton.current) : (datos ?? new FormData());
    if (!datos || mismosDatos(f, datos)) f.set("seguro", "si");
    mandar(f);
  };

  // React vacía el formulario después de repetir ese toque: lo escrito vuelve a su sitio.
  useEffect(() => {
    if (repetido && ref.current) reponer(ref.current, repetido);
  }, [repetido]);

  // El error se ve: se abre lo plegado y se enfoca el campo. La pantalla solo se mueve si no estaba a la vista (el margen, en ui.css).
  // Una duda se contesta al pie, junto al botón que se acaba de tocar: en una ventana larga, irse al campo la dejaba fuera de la vista.
  useEffect(() => {
    if (!error) return;
    const form = ref.current;
    const campo = error.campo ? form?.elements.namedItem(error.campo) : null;
    const suelto = campo instanceof RadioNodeList ? campo[0] : campo;
    // El de elegir escribiendo manda su valor en un campo oculto: el que se ve es su vecino.
    const control = suelto instanceof HTMLInputElement && suelto.type === "hidden" ? suelto.closest(".u-campo")?.querySelector<HTMLElement>("input:not([type='hidden'])") : suelto;
    const alCampo = control instanceof HTMLElement && !error.seguir && !error.enlace;
    const donde = alCampo ? control : form?.querySelector<HTMLElement>("[data-error-general]");
    for (let d = donde?.closest("details"); d; d = d.parentElement?.closest("details")) d.open = true;
    if (alCampo) control.focus({ preventScroll: true });
    donde?.scrollIntoView({ block: "nearest", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  }, [error]);

  const estado = useMemo(
    () => ({ pendiente, datos, error, corrigiendo, corregir: (campo: string) => campo === error?.campo && setCorrigiendo(true) }),
    [pendiente, datos, error, corrigiendo],
  );
  // Lo que no es de un campo, o pide una respuesta, va al pie: junto al botón que se acaba de tocar.
  const alPie = error && (error.seguir || error.enlace || !error.campo);

  return (
    <ContextoFormulario value={estado}>
      <form
        ref={ref}
        id={id}
        className={className}
        aria-label={etiqueta}
        data-patty={dataPatty}
        // Solo si se toca antes de que la página termine de cargar (React repite ese toque aquí, sin pasar por onSubmit): también pregunta.
        action={async (f) => {
          setRepetido(f);
          pedir(f);
        }}
        onChange={(e) => {
          if (error?.campo && nombreDe(e.target) === error.campo) setCorrigiendo(true);
        }}
        onSubmit={(e) => {
          e.preventDefault();
          boton.current = (e.nativeEvent as SubmitEvent).submitter;
          pedir(new FormData(e.currentTarget, boton.current));
        }}
      >
        {children}
        {alPie && (
          <div className="u-nota u-formulario-pie" data-tono={error.seguir ? "ambar" : "rojo"} role="alert" data-error-general>
            <span>{error.texto}</span>
            {error.seguir && (
              <button type="button" className="u-boton" data-tamano="chico" onClick={seguir}>
                {error.seguir}
              </button>
            )}
            {error.enlace && (
              <Link href={error.enlace.href} className="u-enlace">
                {error.enlace.texto}
              </Link>
            )}
            {error.recargar && (
              <button type="button" className="u-boton" data-tamano="chico" onClick={() => window.location.reload()}>
                Recargar la página
              </button>
            )}
          </div>
        )}
      </form>
      <Dialogo abierto={!!pregunta} alCerrar={() => setPregunta(null)} titulo={pregunta?.c.titulo ?? ""}>
        {pregunta?.c.texto && <div className="u-dialogo-texto">{pregunta.c.texto}</div>}
        <div className="u-dialogo-botones">
          <button type="button" className="u-boton" onClick={() => setPregunta(null)}>
            Mejor no
          </button>
          <button
            type="button"
            className="u-boton"
            data-tipo={pregunta?.c.tono === "peligro" ? "peligro" : "primario"}
            onClick={() => {
              const f = pregunta?.f;
              setPregunta(null);
              if (f) mandar(f);
            }}
          >
            {pregunta?.c.boton}
          </button>
        </div>
      </Dialogo>
    </ContextoFormulario>
  );
}
