"use client";

import { useCallback, useEffect, useMemo, useRef, useSyncExternalStore } from "react";
import type { ListaDe, Renglon } from "@/lib/panel/resultados-reglas";
import { IconoAnuncio } from "../iconos";
import { Hoja } from "../ui/hoja";
import { CajaIcono, ChipEtapa, Enlace, Fila, FotoRedonda, Lista } from "../ui/piezas";

// Quiénes forman cada cifra, en una hoja al lado. La abre cualquier enlace "#lista-…" de la pantalla y queda en la dirección: "Atrás"
// la cierra, y al volver de la ficha de alguien sigue abierta donde estaba. Se puede poner varias veces (cada bloque que llega tarde
// trae las suyas): cada una atiende solo las listas que conoce.

const PREFIJO = "#lista-";
const CAMBIO = "resultados-lista";

const suscribir = (f: () => void) => {
  const eventos = ["hashchange", "popstate", CAMBIO];
  for (const e of eventos) window.addEventListener(e, f);
  return () => {
    for (const e of eventos) window.removeEventListener(e, f);
  };
};
const enLaDireccion = () => (window.location.hash.startsWith(PREFIJO) ? window.location.hash.slice(PREFIJO.length) : "");
/** Cuántas se abrieron desde esta pantalla, una sobre otra (Encuentra24 y, adentro, un anuncio). 0: venía en la dirección. */
const abiertasAqui = () => (enLaDireccion() ? Number((window.history.state as { lista?: number } | null)?.lista ?? 0) : 0);

export function Listas({ listas }: { listas: ListaDe[] }) {
  const clave = useSyncExternalStore(suscribir, enLaDireccion, () => "");
  const porClave = useMemo(() => new Map(listas.map((l) => [l.clave, l])), [listas]);
  const lista = porClave.get(clave);
  // Un doble toque en la equis no puede regresar dos pantallas.
  const cerrando = useRef(false);
  useEffect(() => {
    cerrando.current = false;
  }, [clave]);

  useEffect(() => {
    const alTocar = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const enlace = (e.target as Element | null)?.closest<HTMLAnchorElement>(`a[href^="${PREFIJO}"]`);
      const cual = enlace?.hash.slice(PREFIJO.length);
      if (!cual || !porClave.has(cual)) return;
      // Sin esto el enlace buscaría un lugar de la página con ese nombre.
      e.preventDefault();
      window.history.pushState({ lista: abiertasAqui() + 1 }, "", `${PREFIJO}${cual}`);
      window.dispatchEvent(new Event(CAMBIO));
    };
    document.addEventListener("click", alTocar, true);
    return () => document.removeEventListener("click", alTocar, true);
  }, [porClave]);

  const cerrar = useCallback(() => {
    if (cerrando.current || !enLaDireccion()) return;
    cerrando.current = true;
    const abiertas = abiertasAqui();
    if (abiertas > 0) window.history.go(-abiertas);
    else {
      // Con el estado que puso Next, Next no se entera del cambio y al refrescar volvería a escribir "#lista-…".
      window.history.replaceState(null, "", window.location.pathname + window.location.search);
      window.dispatchEvent(new Event(CAMBIO));
    }
  }, []);

  return (
    <Hoja abierta={!!lista} alCerrar={cerrar} titulo={lista?.titulo ?? "Lista"}>
      {lista && (
        <div className="u-resultados-hoja" key={lista.clave}>
          {lista.apoyo && <p className="u-resultados-hoja-apoyo">{lista.apoyo}</p>}
          <Lista etiqueta={lista.titulo}>
            {lista.renglones.map((x) => (
              <Fila key={x.id} href={x.href} izquierda={<Dibujo de={x} />} titulo={x.titulo} detalle={x.detalle} derecha={(x.derecha || x.etapa) && <Derecha de={x} />} />
            ))}
          </Lista>
          {lista.total > lista.renglones.length && (
            <p className="u-resultados-hoja-apoyo">
              Se ven {lista.renglones.length} de {lista.total}. <Enlace href="/panel/clientes">Buscar en Clientes</Enlace>
            </p>
          )}
        </div>
      )}
    </Hoja>
  );
}

function Dibujo({ de }: { de: Renglon }) {
  if (!de.telefono) return <CajaIcono Icono={IconoAnuncio} />;
  // Quien no tiene nombre sale con su teléfono: ese no da una inicial.
  return <FotoRedonda nombre={/^\+?\d/.test(de.titulo) ? null : de.titulo} telefono={de.telefono} />;
}

function Derecha({ de }: { de: Renglon }) {
  return (
    <span className="u-resultados-hoja-derecha">
      {de.derecha && <strong>{de.derecha}</strong>}
      {de.etapa && <ChipEtapa etapa={de.etapa} />}
    </span>
  );
}
