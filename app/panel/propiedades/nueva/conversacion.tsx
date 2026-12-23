"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { clasificarFalla, mensajeDeFalla } from "@/lib/panel/fallas";
import { MAX_MENSAJE, alDia, anotar, contestar, numeroPendiente, opcionesDe, preguntar, sinContestar, tocar, type Alta, type Opcion } from "@/lib/propiedades/contar-casa";
import { esencialesQueFaltan } from "@/lib/propiedades/datos-casa";
import { sinConexion, useBorradorTexto } from "../../conservar-borrador";
import { IconoAlerta, IconoEnviar, IconoMicrofono } from "../../iconos";
import { COMPUTADORA, suavidad } from "../../redes/navegador";
import { useNotaDeVoz } from "../[id]/redes/nota-de-voz";
import { contarCasa, type ComoSeEntendio } from "./acciones";
import { leerAlta, type CambiarAlta } from "./en-curso";
import { useLoYaEscrito } from "./ya-escrito";

// Contar la casa: ella escribe o habla, y se le contesta qué se anotó y qué falta (lib/propiedades/contar-casa.ts). Lo corto lo resuelve el
// navegador al instante; lo demás se manda a entender. Un mensaje sin contestar (falló, o se recargó la página) se puede volver a intentar.

export interface Charla {
  pensando: boolean;
  /** Por qué no llegó la última contestación. */
  falla: string | null;
  como: ComoSeEntendio | null;
  /** Lo que se pegó también dice si lo leyó la IA o el código. */
  alEntender: (como: ComoSeEntendio) => void;
  enviar: (texto: string) => void;
  elegir: (o: Opcion) => void;
  reintentar: () => void;
}

/** Va en la pantalla y no en la conversación: si se pasa a otra forma mientras contesta, la respuesta llega igual. */
export function useCharla(corredorId: string, cambiar: CambiarAlta): Charla {
  const [pensando, setPensando] = useState(false);
  const [falla, setFalla] = useState<string | null>(null);
  const [como, setComo] = useState<ComoSeEntendio | null>(null);

  const entender = async (enviada: Alta) => {
    if (sinConexion()) return setFalla(mensajeDeFalla("sin-conexion", "mandar"));
    const dicho = sinContestar(enviada.lineas);
    setPensando(true);
    setFalla(null);
    try {
      const r = await contarCasa({ lineas: enviada.lineas, casa: enviada.casa, pregunta: enviada.pregunta, numero: numeroPendiente(enviada) });
      if (!r.ok) return setFalla(r.motivo);
      setComo(r.como);
      // Si mientras tanto empezó de nuevo, esta contestación ya no es de esta casa.
      cambiar((a) => (sinContestar(a.lineas) === dicho ? anotar(a, r.ficha, dicho, enviada.casa) : a));
    } catch (e) {
      setFalla(mensajeDeFalla(clasificarFalla(e, { enLinea: navigator.onLine }), "mandar"));
    } finally {
      setPensando(false);
    }
  };
  return {
    pensando,
    falla,
    como,
    alEntender: setComo,
    enviar: (texto) => {
      const ahora = alDia(leerAlta(corredorId));
      const lista = contestar(ahora, texto);
      setFalla(null);
      cambiar(() => lista ?? preguntar(ahora, texto));
      if (!lista) void entender(leerAlta(corredorId));
    },
    elegir: (o) => {
      setFalla(null);
      cambiar((a) => tocar(alDia(a), o));
    },
    reintentar: () => void entender(leerAlta(corredorId)),
  };
}

const enComputadora = () => window.matchMedia(COMPUTADORA).matches;
/** Tocar un botón no le quita el foco a la caja: en el teléfono el teclado sigue como estaba. */
const sinQuitarElFoco = (e: React.MouseEvent) => e.preventDefault();

const EJEMPLOS = [
  "Vendo casa en Escazú, 3 cuartos, 2 baños y medio, 220 m² de construcción, con piscina, en $450 mil",
  "Alquilo apartamento amueblado en Santa Ana, 2 cuartos, 90 m², $1.800 al mes",
  "Lote de 1.000 m² en Atenas con agua y luz, en 95 millones",
];

export function Conversacion({ alta, charla, zonas, asistente, demo, alRevisar }: { alta: Alta; charla: Charla; /** Las que más usa, para tocarlas. */ zonas: string[]; asistente: string; demo: boolean; /** En el teléfono, abre la ficha con su botón de guardar. */ alRevisar: () => void }) {
  const a = useMemo(() => alDia(alta), [alta]);
  const [texto, setTexto] = useState("");
  const [sinVoz, setSinVoz] = useState<string | null>(null);
  const lista = useRef<HTMLOListElement>(null);
  const fin = useRef<HTMLDivElement>(null);
  const caja = useRef<HTMLTextAreaElement>(null);
  const idCaja = useId();
  useBorradorTexto("casa-contada", texto, setTexto);
  useLoYaEscrito(caja, setTexto);
  const { pensando, falla, como } = charla;

  const escribir = (t: string) => {
    setTexto(t.slice(0, MAX_MENSAJE));
    caja.current?.focus();
  };
  const voz = useNotaDeVoz(
    (dicho) => {
      setSinVoz(null);
      escribir(texto.trim() ? `${texto.trim()} ${dicho}` : dicho);
    },
    (motivo) => setSinVoz(motivo),
  );

  // Lo último dicho queda a la vista: en la computadora se mueve solo la conversación; en el teléfono, la página.
  const cuantas = a.lineas.length;
  const antes = useRef({ cuantas: 0, cuando: 0 });
  useEffect(() => {
    // Al volver a una conversación empezada, de una vez; lo que se va diciendo, con movimiento.
    const behavior = cuantas - antes.current.cuantas > 2 ? "auto" : suavidad();
    antes.current = { cuantas, cuando: Date.now() };
    if (cuantas === 0 && !pensando) return;
    if (enComputadora()) lista.current?.scrollTo({ top: lista.current.scrollHeight, behavior });
    else fin.current?.scrollIntoView({ block: "end", behavior });
  }, [cuantas, pensando, falla]);
  useEffect(() => {
    // Al mandar se cierra el teclado del teléfono y vuelven las barras: lo que se acaba de decir no queda tapado.
    const alCambiarTeclado = new MutationObserver(() => {
      if (Date.now() - antes.current.cuando < 1500) fin.current?.scrollIntoView({ block: "end", behavior: suavidad() });
    });
    alCambiarTeclado.observe(document.documentElement, { attributeFilter: ["data-teclado"] });
    return () => alCambiarTeclado.disconnect();
  }, []);

  const enviar = () => {
    const t = texto.trim();
    if (!t || pensando) return;
    setTexto("");
    setSinVoz(null);
    charla.enviar(t);
  };

  const debe = !pensando && !!sinContestar(a.lineas);
  const opciones = pensando || debe ? [] : opcionesDe(a, zonas);
  const completa = !esencialesQueFaltan(a.casa).length && !a.duda;
  const nota = demo ? "En la demostración entiendo lo básico, sin IA." : como === "sin_energia" ? `${asistente} se quedó sin energía este mes: anota lo básico, sin IA.` : null;
  return (
    <section className="u-casanueva-charla" aria-label={`Cuéntale la casa a ${asistente}`}>
      <ol className="u-casanueva-lineas" ref={lista} aria-live="polite" aria-label="Conversación" tabIndex={0}>
        {cuantas === 0 && (
          <li className="u-casanueva-linea" data-autor="asistente">
            Cuéntame la casa como se la contarías a una colega: si se vende o se alquila, qué es, dónde queda y el precio. Yo voy llenando la ficha.
          </li>
        )}
        {a.lineas.map((l, i) => (
          <li key={i} className="u-casanueva-linea" data-autor={l.autor}>
            {l.texto}
          </li>
        ))}
        {pensando && (
          <li className="u-casanueva-linea" data-autor="asistente">
            Anotando…
          </li>
        )}
        {cuantas === 0 && !pensando && (
          <li className="u-casanueva-ejemplos">
            <span className="u-suave u-chico">Por ejemplo</span>
            {EJEMPLOS.map((e) => (
              <button key={e} type="button" className="u-casanueva-ejemplo" onClick={() => escribir(e)}>
                {e}
              </button>
            ))}
          </li>
        )}
      </ol>
      <div className="u-casanueva-pie">
        {debe && (
          <div className="u-nota u-casanueva-debe" data-tono="ambar" role="alert">
            <IconoAlerta tamano={18} />
            <span className="u-nota-texto">{falla ?? "Esto quedó sin contestar."}</span>
            <button type="button" className="u-boton" data-tamano="chico" onClick={charla.reintentar}>
              Volver a intentar
            </button>
          </div>
        )}
        {(opciones.length > 0 || completa) && !pensando && !debe && (
          <div className="u-casanueva-opciones" role="group" aria-label="Respuestas rápidas">
            {completa && (
              <button type="button" className="u-boton u-solo-tel" data-tipo="primario" data-tamano="chico" onClick={alRevisar}>
                Revisar y guardar
              </button>
            )}
            {opciones.map((o) => (
              <button
                key={o.texto}
                type="button"
                className="u-boton"
                data-tamano="chico"
                onMouseDown={sinQuitarElFoco}
                onClick={(e) => {
                  // El botón desaparece con la respuesta: quien lo usó con el teclado sigue en la caja.
                  if (enComputadora() || document.activeElement === e.currentTarget) caja.current?.focus({ preventScroll: true });
                  charla.elegir(o);
                }}
              >
                {o.texto}
              </button>
            ))}
          </div>
        )}
        <form
          className="u-casanueva-caja"
          onSubmit={(e) => {
            e.preventDefault();
            enviar();
          }}
        >
          <label className="u-oculto" htmlFor={idCaja}>
            Cuenta la casa
          </label>
          <textarea
            ref={caja}
            id={idCaja}
            className="u-entrada u-casanueva-entrada"
            rows={1}
            value={texto}
            maxLength={MAX_MENSAJE}
            enterKeyHint="send"
            placeholder={voz.estado === "grabando" ? "Grabando… toca el cuadro para terminar" : voz.estado === "transcribiendo" ? "Pasando tu voz a texto…" : a.pregunta || a.duda ? "Escribe tu respuesta" : cuantas ? "Agrega o corrige algo" : "Vendo casa en Escazú…"}
            disabled={voz.estado !== "libre"}
            onChange={(e) => setTexto(e.target.value)}
            onKeyDown={(e) => {
              if (e.key !== "Enter" || e.shiftKey || e.nativeEvent.isComposing) return;
              e.preventDefault();
              enviar();
            }}
            data-patty="casa-nueva-texto"
          />
          <button
            type="button"
            className="u-boton-icono u-casanueva-voz"
            data-grabando={voz.estado === "grabando" ? "si" : undefined}
            onClick={() => (voz.estado === "grabando" ? voz.terminar() : void voz.empezar())}
            disabled={voz.estado === "transcribiendo"}
            aria-label={voz.estado === "grabando" ? "Terminar de grabar" : "Contarla con la voz"}
            data-patty="casa-nueva-voz"
          >
            {voz.estado === "grabando" ? <span className="u-casanueva-parar" aria-hidden /> : <IconoMicrofono tamano={20} />}
          </button>
          <button type="submit" className="u-boton u-casanueva-enviar" data-tipo="primario" disabled={pensando || !texto.trim()} onMouseDown={sinQuitarElFoco} aria-label="Enviar">
            <IconoEnviar tamano={18} />
          </button>
        </form>
        {(sinVoz || nota) && (
          <p className="u-suave u-chico" role={sinVoz ? "alert" : undefined}>
            {sinVoz ?? nota}
          </p>
        )}
      </div>
      <div ref={fin} className="u-casanueva-fin" />
    </section>
  );
}

