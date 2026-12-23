"use client";

import { createContext, useContext, useEffect, useMemo, useRef, useState } from "react";
import { alAtras, alElegir, alSiguiente, numeroDePaso, pasoGuardado, pasoVisible, type Eleccion } from "@/lib/panel/pasos";
import { IconoAtras, IconoCheck, IconoFlecha } from "../iconos";
import { avisar } from "../ui/aviso-flotante";
import "./pasos.css";

// Guía paso a paso del panel: "Paso N de M", un paso por pantalla (título, instrucción, dibujo y la acción del paso),
// "Atrás / Ya lo hice, siguiente", "¿No te sale así?" plegado, el paso recordado en el navegador y el avance solo
// cuando los datos dicen que el paso está hecho. Cualquier paso se abre tocándolo. Las reglas, en lib/panel/pasos.ts.

export const FINAL = "listo";

export interface PasoGuia {
  id: string;
  /** Nombre corto para el progreso ("Tus casas"). */
  nombre: string;
  titulo: string;
  contenido: React.ReactNode;
  ilustracion?: React.ReactNode;
  ayuda?: { p: string; r: React.ReactNode }[];
  /** Texto del botón de seguir; null: sin botón (la acción del paso es la que avanza). */
  siguiente?: string | null;
}

export interface PropsAsistente {
  /** Prefijo de ids y de data-patty ("empezar", "anuncio"…). */
  id: string;
  /** Para el lector de pantalla: "Pasos para preparar a tu asistente". */
  etiqueta: string;
  pasos: PasoGuia[];
  final: { titulo: string; contenido: React.ReactNode; ilustracion?: React.ReactNode };
  /** Pasos que los datos dan por hechos: al llegar se saltan solos y se marcan en el progreso. */
  cumplidos?: string[];
  /** Clave de localStorage (clavePasos); null: no se recuerda. */
  clave?: string | null;
}

interface Control {
  paso: string;
  siguiente(): void;
  ir(p: string): void;
}

const ContextoPasos = createContext<Control | null>(null);

/** Para que la acción de un paso (elegir destino, copiar…) pueda avanzar la guía. */
export function usePasos(): Control {
  return useContext(ContextoPasos) ?? { paso: "", siguiente: () => {}, ir: () => {} };
}

function leer(clave: string): string | null {
  try {
    return window.localStorage.getItem(clave);
  } catch {
    return null;
  }
}
function guardar(clave: string, valor: string) {
  try {
    window.localStorage.setItem(clave, valor);
  } catch {
    // sin almacenamiento: solo no se recuerda
  }
}

export function AsistentePasos({ id, etiqueta, pasos, final, cumplidos, clave = null }: PropsAsistente) {
  const ids = useMemo(() => [...pasos.map((p) => p.id), FINAL], [pasos]);
  const hechos = useMemo(() => new Set(cumplidos ?? []), [cumplidos]);
  const conDatos = cumplidos !== undefined;
  const cumplido = (p: string) => hechos.has(p);
  const [eleccion, setEleccion] = useState<Eleccion<string>>({ elegido: null, fijo: false });
  const [leido, setLeido] = useState(!clave);
  const raiz = useRef<HTMLDivElement>(null);

  // Lo guardado se lee después del primer dibujo (en el servidor no hay navegador).
  useEffect(() => {
    if (!clave) return;
    const g = pasoGuardado(ids, leer(clave), conDatos ? (p) => hechos.has(p) : undefined);
    /* eslint-disable react-hooks/set-state-in-effect -- localStorage solo existe en el navegador: se lee ya montado para no desajustar la hidratación */
    if (g) setEleccion((e) => (e.elegido ? e : { elegido: g, fijo: false }));
    setLeido(true);
    /* eslint-enable react-hooks/set-state-in-effect */
    // Solo al llegar: después manda lo que la persona toque.
    // eslint-disable-next-line react-hooks/exhaustive-deps -- se lee una vez por guía, no en cada cambio de datos
  }, [clave, ids]);

  const paso = pasoVisible(ids, eleccion, cumplido);
  const actual = pasos.find((p) => p.id === paso) ?? null;

  useEffect(() => {
    if (clave && leido) guardar(clave, paso);
  }, [clave, leido, paso]);

  // Al cambiar de paso, el foco va al título (lector de pantalla y teclado) y el paso queda a la vista. Al llegar, no.
  const mostrado = useRef<string | null>(null);
  useEffect(() => {
    if (!leido) return;
    const antes = mostrado.current;
    mostrado.current = paso;
    if (antes === null || antes === paso) return;
    const t = raiz.current?.querySelector<HTMLElement>(`#${id}-paso-titulo`);
    t?.focus({ preventScroll: true });
    const caja = raiz.current?.getBoundingClientRect();
    if (caja && caja.top < 0) raiz.current?.scrollIntoView({ block: "start", behavior: "smooth" });
  }, [paso, leido, id]);

  const control: Control = {
    paso,
    siguiente: () => setEleccion(alSiguiente(ids, paso, cumplido)),
    ir: (p) => setEleccion(alElegir(p, cumplido)),
  };
  const { numero, total } = numeroDePaso(ids, paso);
  const indiceActual = ids.indexOf(paso);

  return (
    <ContextoPasos.Provider value={control}>
      <div className="u-pasos" ref={raiz} data-paso={paso} data-patty={`${id}-guia`}>
        <nav className="u-pasos-indice" aria-label={etiqueta}>
          <p className="u-pasos-cuenta">{paso === FINAL ? "Todo listo" : `Paso ${numero} de ${total}`}</p>
          <ol className="u-pasos-lista">
            {pasos.map((p, i) => {
              const hecho = cumplido(p.id) || i < indiceActual;
              const esActual = p.id === paso;
              return (
                <li key={p.id} className="u-pasos-punto" data-estado={esActual ? "actual" : hecho ? "hecho" : "falta"}>
                  <button
                    type="button"
                    className="u-pasos-ir"
                    onClick={() => control.ir(p.id)}
                    aria-current={esActual ? "step" : undefined}
                    data-patty={`${id}-paso-${p.id}`}
                  >
                    <span className="u-pasos-numero" aria-hidden>
                      {hecho && !esActual ? <IconoCheck tamano={15} /> : i + 1}
                    </span>
                    <span className="u-pasos-nombre">{p.nombre}</span>
                    {hecho && <span className="u-oculto"> (hecho)</span>}
                  </button>
                </li>
              );
            })}
          </ol>
        </nav>

        <section className="u-tarjeta u-pasos-tarjeta" aria-labelledby={`${id}-paso-titulo`}>
          <div className="u-pasos-paso" data-dibujo={(actual ?? final).ilustracion ? "si" : undefined}>
            <div className="u-pasos-texto">
              <h2 id={`${id}-paso-titulo`} className="u-pasos-titulo" tabIndex={-1}>
                {!actual && (
                  <span className="u-pasos-listo" aria-hidden>
                    <IconoCheck tamano={18} />
                  </span>
                )}
                {(actual ?? final).titulo}
              </h2>
              {(actual ?? final).contenido}
              {actual?.ayuda && actual.ayuda.length > 0 && (
                <details data-patty={`${id}-ayuda`}>
                  <summary className="u-enlace">¿No te sale así?</summary>
                  <dl className="u-pasos-ayuda">
                    {actual.ayuda.map((a) => (
                      <div key={a.p}>
                        <dt>{a.p}</dt>
                        <dd>{a.r}</dd>
                      </div>
                    ))}
                  </dl>
                </details>
              )}
            </div>
            {(actual ?? final).ilustracion && <div className="u-pasos-dibujo">{(actual ?? final).ilustracion}</div>}
          </div>
          {actual && (
            <div className="u-tarjeta-pie u-pasos-pie">
              {indiceActual > 0 && (
                <button type="button" className="u-boton" data-tipo="liso" onClick={() => setEleccion(alAtras(ids, paso, cumplido))} data-patty={`${id}-atras`}>
                  <IconoAtras tamano={17} />
                  Atrás
                </button>
              )}
              {(actual.siguiente !== null || cumplido(actual.id)) && (
                <button
                  type="button"
                  className="u-boton u-pasos-siguiente"
                  data-tipo={cumplido(actual.id) ? "primario" : undefined}
                  onClick={control.siguiente}
                  data-patty={`${id}-siguiente`}
                >
                  {cumplido(actual.id) ? "Siguiente" : (actual.siguiente ?? "Ya lo hice, siguiente")}
                  <IconoFlecha tamano={17} />
                </button>
              )}
            </div>
          )}
        </section>

        {indiceActual > 0 && (
          <p className="u-pasos-otra-vez">
            <button type="button" className="u-enlace" onClick={() => control.ir(ids[0])} data-patty={`${id}-empezar-de-nuevo`}>
              Empezar de nuevo
            </button>
          </p>
        )}
      </div>
    </ContextoPasos.Provider>
  );
}

/** Botón para copiar un texto, con "Copiado" unos segundos (y aviso al lector de pantalla). */
export function BotonCopiar({ texto, etiqueta = "Copiar", patty, principal = false }: { texto: string; etiqueta?: string; patty?: string; principal?: boolean }) {
  const [copiado, setCopiado] = useState(false);
  return (
    <>
      <button
        type="button"
        className="u-boton"
        data-tipo={principal ? "suave" : undefined}
        data-patty={patty}
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(texto);
            setCopiado(true);
            setTimeout(() => setCopiado(false), 2500);
          } catch {
            avisar({ texto: "El navegador no dejó copiar. Selecciona el texto y cópialo a mano.", tono: "mal" });
          }
        }}
      >
        {copiado ? <IconoCheck tamano={17} /> : null}
        {copiado ? "Copiado" : etiqueta}
      </button>
      <span className="u-oculto" aria-live="polite">
        {copiado ? "Copiado" : ""}
      </span>
    </>
  );
}
