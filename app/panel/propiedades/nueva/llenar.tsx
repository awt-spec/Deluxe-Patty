"use client";

import { use, useEffect, useId, useRef, useState } from "react";
import { hayAlgo, type Alta } from "@/lib/propiedades/contar-casa";
import {
  BLOQUES,
  NOMBRE_BLOQUE,
  bloqueDe,
  escritoEnFormulario,
  esencialesQueFaltan,
  progresoDe,
  resumenBloque,
  sinSobrantes,
  tituloSolo,
  type Bloque,
  type CampoCasa,
  type CasaEditable,
  type Escrito,
} from "@/lib/propiedades/datos-casa";
import { BotonEnviar } from "../../boton-enviar";
import { IconoDesplegar } from "../../iconos";
import { suavidad } from "../../redes/navegador";
import { ContextoFormulario } from "../../ui/formulario-contexto";
import { Formulario } from "../../ui/formulario";
import { AccionesFijas, Columna, Rejilla, Tarjeta } from "../../ui/piezas";
import { BloqueDescripcion, BloqueMedidas, BloqueOtros, BloquePrecio, BloqueTipo, reponerEscrito } from "../formulario-bloques";
import { crearCasa } from "./acciones";
import { FichaViva, comoQueda } from "./ficha-viva";
import { yaTocado } from "./ya-escrito";

// Llenar la ficha: los cinco bloques seguidos. Lo escrito queda apuntado en la misma casa que se está contando, así se puede pasar de una
// forma a la otra sin perder nada. En el teléfono cada bloque se pliega y deja a la vista lo que ya tiene.

const ESPERA_MS = 300;
/** El campo que se enfoca al tocar un dato en la ficha: las comodidades empiezan por las de tocar. */
const enSuCampo = (campo: CampoCasa) => (campo === "amenidades" ? "comodidad" : campo);

/** Lo que se ve de un bloque sin abrirlo: lo que tiene, o qué le falta de lo importante. */
function loQueTiene(bloque: Bloque, casa: CasaEditable, codigo: string): { texto: string; falta: boolean } {
  const faltan = esencialesQueFaltan(casa).filter((f) => bloqueDe(f) === bloque);
  const texto = resumenBloque(bloque, bloque === "otros" ? { ...casa, codigo: casa.codigo || codigo } : casa);
  if (!faltan.length) return { texto: texto || "Agregar", falta: false };
  const nombre = { operacion: "venta o alquiler", tipo: "qué es", zona: "zona", precio: "precio" };
  return { texto: [texto, `falta ${faltan.map((f) => nombre[f]).join(" y ")}`].filter(Boolean).join(" · "), falta: true };
}

export function LlenarFicha({ alta, codigo, envio, asistente, apuntar, alGuardar }: { alta: Alta; codigo: string; envio: string; asistente: string; /** Lo que se lleva escrito, para no perderlo. */ apuntar: (e: Escrito) => void; alGuardar: () => void }) {
  return (
    <Formulario accion={crearCasa} alListo={alGuardar} className="u-casanueva-llenar" etiqueta="La ficha de la casa">
      <input type="hidden" name="envio" value={envio} />
      {alta.precioSeguro !== null && <input type="hidden" name="precio_seguro" value={alta.precioSeguro} />}
      <Campos alta={alta} codigo={codigo} asistente={asistente} apuntar={apuntar} />
    </Formulario>
  );
}

function Campos({ alta, codigo, asistente, apuntar }: { alta: Alta; codigo: string; asistente: string; apuntar: (e: Escrito) => void }) {
  const caja = useRef<HTMLDivElement>(null);
  const id = useId();
  const { error } = use(ContextoFormulario);
  // Con qué empezaron los campos: lo que se escribe no vuelve a entrar en ellos, que moverían el cursor.
  const [semilla, setSemilla] = useState(alta.casa);
  const [sueltos] = useState(alta.sueltos);
  const [abiertos, setAbiertos] = useState<readonly Bloque[]>(() => [BLOQUES.find((b) => loQueTiene(b, alta.casa, codigo).falta) ?? "tipo"]);

  const apuntarAhora = useRef(apuntar);
  useEffect(() => {
    apuntarAhora.current = apuntar;
  });
  const reloj = useRef<ReturnType<typeof setTimeout>>(undefined);
  const leer = (form: HTMLFormElement | null | undefined) => {
    clearTimeout(reloj.current);
    reloj.current = undefined;
    if (form) apuntarAhora.current(escritoEnFormulario(new FormData(form)));
  };
  useEffect(() => {
    const form = caja.current?.closest("form");
    const empezada = !!form && yaTocado(form);
    reponerEscrito(form, sueltos);
    if (empezada) leer(form);
    // Al irse a otra forma de agregarla, lo último que se escribió también queda.
    return () => {
      if (reloj.current !== undefined) leer(form);
    };
  }, [sueltos]);

  const casa = alta.casa;
  /** Venta o alquiler y qué es cambian los otros bloques: se apuntan de una vez. */
  const elegir = (c: { operacion?: string; tipo?: string }) => {
    const form = caja.current?.closest("form");
    // Otro tipo pide otras medidas y otras comodidades: las que ya había puesto pasan a las que siguen.
    if (c.tipo && form) {
      const e = escritoEnFormulario(new FormData(form));
      setSemilla((s) => ({ ...s, amenidades: e.amenidades?.split("\n").filter(Boolean) ?? [] }));
    }
    leer(form);
  };

  const abrir = (b: Bloque) => setAbiertos((a) => (a.includes(b) ? a : [...a, b]));
  const estaAbierto = (b: Bloque) => abiertos.includes(b) || (!!error?.campo && bloqueDe(error.campo) === b);
  /** Lleva a un campo (tocado en la ficha) o al principio de un bloque. */
  const llevarA = (b: Bloque, campo?: CampoCasa) => {
    abrir(b);
    requestAnimationFrame(() => {
      const seccion = caja.current?.querySelector<HTMLElement>(`[data-bloque="${b}"]`);
      const campos = [...(seccion?.querySelectorAll<HTMLInputElement>("input, select, textarea") ?? [])].filter((c) => c.name === (campo ? enSuCampo(campo) : c.name) && c.type !== "hidden");
      const cual = campos.find((c) => c.checked) ?? campos[0];
      if (campo) cual?.focus({ preventScroll: true });
      (campo ? cual : seccion)?.scrollIntoView({ block: campo ? "center" : "start", behavior: suavidad() });
    });
  };

  const { boton, nota, puede } = comoQueda(alta, asistente);
  const { van, total } = progresoDe(casa);
  const bloques: Record<Bloque, React.ReactNode> = {
    tipo: <BloqueTipo casa={semilla} alCambiar={elegir} />,
    precio: <BloquePrecio casa={semilla} operacion={casa.operacion} />,
    medidas: <BloqueMedidas casa={sinSobrantes({ ...semilla, tipo: casa.tipo })} />,
    descripcion: <BloqueDescripcion casa={semilla} tipo={casa.tipo} titulo={casa.tipo ? tituloSolo({ ...casa, titulo: null }) : "Casa en Escazú"} />,
    otros: <BloqueOtros casa={semilla} operacion={casa.operacion} codigoLibre={codigo} />,
  };
  return (
    <div
      ref={caja}
      onInput={() => {
        clearTimeout(reloj.current);
        reloj.current = setTimeout(() => leer(caja.current?.closest("form")), ESPERA_MS);
      }}
    >
      <Rejilla columnas="lateral">
        <Columna>
          {BLOQUES.map((b, i) => {
            const abierto = estaAbierto(b);
            const { texto, falta } = loQueTiene(b, casa, codigo);
            const siguiente = BLOQUES[i + 1];
            return (
              <section key={b} className="u-tarjeta u-casanueva-seccion" data-bloque={b} data-abierta={abierto ? "si" : "no"} aria-labelledby={`${id}-${b}`}>
                <h2 className="u-casanueva-seccion-cabeza" id={`${id}-${b}`}>
                  <span className="u-tarjeta-titulo u-solo-pc">{NOMBRE_BLOQUE[b]}</span>
                  <button type="button" className="u-casanueva-seccion-boton u-solo-tel" aria-expanded={abierto} aria-controls={`${id}-${b}-campos`} onClick={() => setAbiertos((a) => (a.includes(b) ? a.filter((x) => x !== b) : [...a, b]))}>
                    <span className="u-casanueva-seccion-texto">
                      <span className="u-tarjeta-titulo">{NOMBRE_BLOQUE[b]}</span>
                      <span className="u-casanueva-seccion-resumen" data-falta={falta ? "si" : undefined}>
                        {texto}
                      </span>
                    </span>
                    <IconoDesplegar tamano={18} />
                  </button>
                </h2>
                {/* Abierta por un error, sigue abierta mientras se corrige. Solo los campos: el foco en su encabezado la abriría y el toque la volvería a cerrar. */}
                <div className="u-casanueva-seccion-campos" id={`${id}-${b}-campos`} onFocus={() => abrir(b)}>
                  {bloques[b]}
                  {siguiente && (
                    <button
                      type="button"
                      className="u-boton u-solo-tel"
                      onClick={() => {
                        setAbiertos((a) => a.filter((x) => x !== b));
                        llevarA(siguiente);
                      }}
                    >
                      Sigue: {NOMBRE_BLOQUE[siguiente].toLowerCase()}
                    </button>
                  )}
                </div>
              </section>
            );
          })}
        </Columna>
        <aside className="u-casanueva-lado u-solo-pc" aria-label="Así va la ficha">
          <Tarjeta titulo="Así va la ficha" className="u-casanueva-asi-va">
            <FichaViva alta={alta} codigo={codigo} alTocar={(campo) => llevarA(bloqueDe(campo)!, campo)} />
            <div className="u-casanueva-guardar">
              <BotonEnviar tipo="primario" ancho="todo" texto={boton} pendiente="Guardando…" dataPatty="casa-nueva-guardar" />
              {hayAlgo(alta) && (
                <p className="u-suave u-chico" data-falta={puede ? undefined : "si"}>
                  {nota}
                </p>
              )}
            </div>
          </Tarjeta>
        </aside>
      </Rejilla>
      <AccionesFijas etiqueta="Guardar la casa">
        <span className="u-casanueva-van">
          {van} de {total} datos
        </span>
        <BotonEnviar tipo="primario" texto={boton} pendiente="Guardando…" dataPatty="casa-nueva-guardar" />
      </AccionesFijas>
    </div>
  );
}
