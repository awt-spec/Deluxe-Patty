"use client";

import { use, useDeferredValue, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { coincide, paraBuscar } from "@/lib/panel/formato-panel";
import { IconoCerrar, IconoDesplegar } from "../iconos";
import { Miniatura } from "../miniatura";
import { ContextoFormulario, motivoDe } from "./formulario-contexto";

// Elegir un cliente o una casa escribiendo: busca sin tildes ni mayúsculas, se maneja con flechas y Enter, y manda el valor en un
// campo oculto. Para listas cortas y fijas (la moneda, la etapa) sigue siendo mejor CampoLista o CampoFichas.

export interface OpcionElegir {
  valor: string;
  nombre: string;
  detalle?: string;
  /** Foto de la casa. */
  foto?: string | null;
  /** Por qué no se puede elegir ("Vendida"): sale apagada y con su motivo. */
  apagada?: string;
  /** Con qué más se encuentra: teléfono, código, zona. */
  buscar?: string;
  /** Título de su parte de la lista ("Le interesan", "Las demás"). Las del mismo grupo van seguidas. */
  grupo?: string;
}

const A_LA_VISTA = 60;
const ELIGE = "Elige de la lista.";

// Medidas de la lista: lo más y lo menos alta, lo menos ancha, y cuánto se aparta del campo y del borde de la pantalla.
const ALTA = 316;
const BAJITA = 96;
const ANGOSTA = 240;
const APARTE = 4;
const BORDE = 8;

/**
 * La lista va pegada al campo pero por encima de todo: adentro de una ventana bajita se cortaba. Abre hacia abajo o, si ahí no cabe
 * (el teclado del teléfono, el final de la pantalla) y arriba hay más sitio, hacia arriba. Ese lado no cambia mientras se escribe.
 */
function useJuntoAlCampo(abierta: boolean, campo: React.RefObject<HTMLElement | null>, lista: React.RefObject<HTMLElement | null>) {
  const sube = useRef<boolean | null>(null);
  useLayoutEffect(() => {
    const l = lista.current;
    if (!abierta || !l) {
      sube.current = null;
      return;
    }
    // Un navegador viejo no sabe ponerla por encima de todo: queda pegada al campo igual, pero dentro de su ventana.
    if (l.showPopover && !l.matches(":popover-open")) l.showPopover();
    const poner = () => {
      const c = campo.current?.getBoundingClientRect();
      if (!c) return;
      const vista = window.visualViewport;
      const techo = vista?.offsetTop ?? 0;
      const abajo = techo + (vista?.height ?? window.innerHeight) - c.bottom - APARTE - BORDE;
      const arriba = c.top - techo - APARTE - BORDE;
      const completa = Array.from(l.children).reduce((alto, x) => alto + x.scrollHeight, 0);
      sube.current ??= abajo < Math.min(ALTA, completa) && arriba > abajo;
      const pantalla = document.documentElement.clientWidth;
      const ancho = Math.min(Math.max(ANGOSTA, c.width), pantalla - 2 * BORDE);
      Object.assign(l.style, {
        width: `${ancho}px`,
        maxHeight: `${Math.max(BAJITA, Math.min(ALTA, sube.current ? arriba : abajo))}px`,
        left: `${Math.max(BORDE, Math.min(c.left, pantalla - ancho - BORDE))}px`,
        top: sube.current ? "auto" : `${c.bottom + APARTE}px`,
        bottom: sube.current ? `${window.innerHeight - c.top + APARTE}px` : "auto",
      });
    };
    poner();
    // El campo se mueve por muchas razones y no todas avisan (se desliza su ventana, se esconde la barra al escribir, sale un motivo
    // arriba): mientras está abierta se mira en cada cuadro. Si cambió la pantalla (el teclado del teléfono), se elige lado otra vez.
    const pantalla = () => `${window.innerHeight} ${window.visualViewport?.height ?? 0}`;
    const lugar = () => {
      const c = campo.current?.getBoundingClientRect();
      return c ? `${c.left} ${c.top} ${c.width} ${c.height}` : "";
    };
    let antes = { pantalla: pantalla(), lugar: lugar() };
    let cuadro = requestAnimationFrame(function mirar() {
      const ahora = { pantalla: pantalla(), lugar: lugar() };
      if (ahora.pantalla !== antes.pantalla) sube.current = null;
      if (ahora.pantalla !== antes.pantalla || ahora.lugar !== antes.lugar) poner();
      antes = ahora;
      cuadro = requestAnimationFrame(mirar);
    });
    return () => cancelAnimationFrame(cuadro);
  });
}

export function CampoElegir({
  nombre,
  etiqueta,
  opciones,
  valor = "",
  marcador = "Escribe para buscar",
  sinResultados = "No hay nada con ese nombre.",
  ayuda,
  opcional = false,
  sinEtiqueta = false,
  alCambiar,
  dataPatty,
}: {
  nombre: string;
  etiqueta: string;
  opciones: OpcionElegir[];
  valor?: string;
  marcador?: string;
  sinResultados?: string;
  ayuda?: React.ReactNode;
  opcional?: boolean;
  sinEtiqueta?: boolean;
  alCambiar?: (valor: string) => void;
  dataPatty?: string;
}) {
  const id = useId();
  const formulario = use(ContextoFormulario);
  const caja = useRef<HTMLDivElement>(null);
  const entrada = useRef<HTMLInputElement>(null);
  const lista = useRef<HTMLDivElement>(null);
  const [elegido, setElegido] = useState(valor);
  const [anterior, setAnterior] = useState(valor);
  const [abierta, setAbierta] = useState(false);
  /** Lo que se está escribiendo; null, si no se está buscando (se ve el nombre de lo elegido). */
  const [texto, setTexto] = useState<string | null>(null);
  const [marcada, setMarcada] = useState(0);
  // Si el servidor trae otro valor (al deshacer, por ejemplo), manda ese.
  if (valor !== anterior) {
    setAnterior(valor);
    setElegido(valor);
    setTexto(null);
  }

  const actual = opciones.find((o) => o.valor === elegido) ?? null;
  const preparadas = useMemo(() => opciones.map((o) => ({ o, t: paraBuscar(`${o.nombre} ${o.detalle ?? ""} ${o.buscar ?? ""}`) })), [opciones]);
  const consulta = useDeferredValue(texto ?? "");
  const halladas = useMemo(() => preparadas.filter((x) => coincide(x.t, consulta)).map((x) => x.o), [preparadas, consulta]);
  const visibles = halladas.slice(0, A_LA_VISTA);
  const alcance = Math.min(marcada, Math.max(0, visibles.length - 1));
  useJuntoAlCampo(abierta, caja, lista);

  /** Escribió algo, no eligió y siguió de largo. No se guarda así: iría lo de antes, y nadie lo notaría. */
  const suelto = texto !== null && !abierta;
  // Si nada se llama así, elegir de la lista no ayuda: se repite lo que ella decía.
  const falta = suelto ? (preparadas.some((x) => coincide(x.t, texto)) ? ELIGE : sinResultados) : "";
  const malo = falta || motivoDe(formulario, nombre);
  useLayoutEffect(() => entrada.current?.setCustomValidity(falta), [falta]);

  // Al vaciar el formulario después de guardar, este también.
  useEffect(() => {
    const form = entrada.current?.form;
    if (!form) return;
    const vaciar = () => {
      setElegido(valor);
      setTexto(null);
      setAbierta(false);
    };
    form.addEventListener("reset", vaciar);
    return () => form.removeEventListener("reset", vaciar);
  }, [valor]);

  useEffect(() => {
    if (!abierta) return;
    caja.current?.querySelector('[data-marcada="si"]')?.scrollIntoView({ block: "nearest" });
  }, [abierta, alcance]);

  const abrir = () => {
    if (abierta) return;
    setMarcada(texto ? 0 : Math.max(0, opciones.findIndex((o) => o.valor === elegido)));
    setAbierta(true);
  };
  const cerrar = () => {
    setAbierta(false);
    setTexto(null);
  };
  const poner = (v: string) => {
    if (v !== elegido) {
      setElegido(v);
      alCambiar?.(v);
      formulario.corregir?.(nombre);
    }
    cerrar();
  };
  /** Se fue del campo con algo escrito. */
  const salir = () => {
    const q = paraBuscar(texto ?? "");
    // Borró el nombre: quiere dejarlo vacío.
    if (texto !== null && !q && elegido) return poner("");
    if (!q || (actual && paraBuscar(actual.nombre) === q)) return cerrar();
    // Un nombre completo es ese; a medias, o si hay dos iguales, no se adivina.
    const suyas = opciones.filter((o) => !o.apagada && paraBuscar(o.nombre) === q);
    if (suyas.length === 1) poner(suyas[0]!.valor);
    else setAbierta(false);
  };
  const mover = (paso: number) => {
    if (!abierta) return abrir();
    // Salta las que no se pueden elegir.
    for (let i = alcance + paso, n = 0; n < visibles.length; i += paso, n++) {
      const j = (i + visibles.length) % visibles.length;
      if (!visibles[j]!.apagada) return setMarcada(j);
    }
  };

  return (
    <div className="u-campo" data-error={malo ? "si" : undefined}>
      <label htmlFor={id} className={sinEtiqueta ? "u-oculto" : "u-campo-nombre"}>
        {etiqueta}
        {opcional && <span className="u-campo-opcional"> (si quieres)</span>}
      </label>
      <div
        ref={caja}
        className="u-escoger"
        data-abierta={abierta ? "si" : undefined}
        onBlur={(e) => {
          // Si solo se pasó a otra ventana o aplicación, el campo sigue teniendo el foco: no se ha ido.
          if (!e.currentTarget.contains(e.relatedTarget) && document.activeElement !== entrada.current) salir();
        }}
      >
        <input type="hidden" name={nombre} value={elegido} />
        {actual?.foto && texto === null && (
          <span className="u-escoger-foto" aria-hidden>
            <Miniatura src={actual.foto} ancho={80} />
          </span>
        )}
        <input
          ref={entrada}
          id={id}
          type="text"
          role="combobox"
          className="u-entrada u-escoger-entrada"
          data-foto={actual?.foto && texto === null ? "si" : undefined}
          value={texto ?? actual?.nombre ?? ""}
          placeholder={marcador}
          autoComplete="off"
          aria-expanded={abierta}
          aria-controls={`${id}-lista`}
          aria-autocomplete="list"
          aria-activedescendant={abierta && visibles.length ? `${id}-${alcance}` : undefined}
          aria-invalid={malo ? true : undefined}
          aria-describedby={malo ? `${id}-error` : ayuda ? `${id}-ayuda` : undefined}
          data-patty={dataPatty}
          onClick={abrir}
          onFocus={(e) => e.target.select()}
          onChange={(e) => {
            setTexto(e.target.value);
            setMarcada(0);
            setAbierta(true);
          }}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown" || e.key === "ArrowUp") {
              e.preventDefault();
              mover(e.key === "ArrowDown" ? 1 : -1);
            } else if (e.key === "Enter" && abierta) {
              // Con la lista abierta, Enter elige; no manda el formulario.
              e.preventDefault();
              // La lista se dibuja un instante después de escribir. Si todavía es la de antes, manda lo escrito: si no, con «Ana» y Enter
              // enseguida quedaría elegido otro.
              const alDia = consulta === (texto ?? "");
              const o = alDia ? visibles[alcance] : preparadas.find((x) => coincide(x.t, texto ?? ""))?.o;
              if (o && !o.apagada) poner(o.valor);
            } else if (e.key === "Enter" && suelto) {
              e.preventDefault();
              abrir();
            } else if (e.key === "Escape" && (abierta || suelto)) {
              e.preventDefault();
              e.stopPropagation();
              cerrar();
            }
          }}
        />
        {elegido && texto === null ? (
          <button
            type="button"
            className="u-escoger-boton"
            aria-label={`Quitar ${actual?.nombre ?? "lo elegido"}`}
            onClick={() => {
              poner("");
              entrada.current?.focus();
            }}
          >
            <IconoCerrar tamano={16} />
          </button>
        ) : (
          <span className="u-escoger-boton" aria-hidden>
            <IconoDesplegar tamano={16} />
          </span>
        )}
        {abierta && (
          // Tocar la lista (o su barra) no le quita el foco al campo: quien elige con el teclado sigue ahí.
          <div ref={lista} popover="manual" className="u-escoger-lista" onMouseDown={(e) => e.preventDefault()}>
            {/* La que se desplaza es la lista misma y se recorre con las flechas: por eso Tab pasa de largo. */}
            <ul id={`${id}-lista`} role="listbox" aria-label={etiqueta} className="u-escoger-opciones" tabIndex={-1}>
              {visibles.map((o, i) => (
                <li
                  key={o.valor}
                  id={`${id}-${i}`}
                  role="option"
                  aria-selected={o.valor === elegido}
                  aria-disabled={o.apagada ? true : undefined}
                  className="u-escoger-opcion"
                  data-marcada={i === alcance ? "si" : undefined}
                  data-grupo={o.grupo && o.grupo !== visibles[i - 1]?.grupo ? o.grupo : undefined}
                  // mousedown y no click: así el campo no pierde el foco antes de elegir.
                  onMouseDown={() => !o.apagada && poner(o.valor)}
                  onMouseEnter={() => !o.apagada && setMarcada(i)}
                >
                  {o.foto !== undefined && (
                    <span className="u-escoger-foto" aria-hidden>
                      {o.foto && <Miniatura src={o.foto} ancho={80} loading="lazy" />}
                    </span>
                  )}
                  <span className="u-escoger-texto">
                    <span className="u-escoger-nombre">{o.nombre}</span>
                    {(o.detalle || o.apagada) && <span className="u-escoger-detalle">{[o.apagada, o.detalle].filter(Boolean).join(" · ")}</span>}
                  </span>
                </li>
              ))}
            </ul>
            {visibles.length === 0 && (
              <p className="u-escoger-nada" role="status">
                {sinResultados}
              </p>
            )}
            {halladas.length > A_LA_VISTA && <p className="u-escoger-nada">Hay {halladas.length - A_LA_VISTA} más: escribe para encontrarlas.</p>}
          </div>
        )}
      </div>
      {malo ? (
        <p className="u-campo-error" id={`${id}-error`} role="alert">
          {malo}
        </p>
      ) : (
        ayuda && (
          <p className="u-campo-ayuda" id={`${id}-ayuda`}>
            {ayuda}
          </p>
        )
      )}
    </div>
  );
}
