"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { IconoDesplegar, IconoFlecha } from "../iconos";

type Icono = (p: { tamano?: number }) => React.ReactNode;

/** Se abre hacia abajo; si ahí no cabe y arriba hay más sitio, hacia arriba. Si no cabe en ninguno, se achica y se desliza por dentro. */
function acomodar(lista: HTMLElement, boton: HTMLElement) {
  const { top, bottom } = boton.getBoundingClientRect();
  const barra = document.querySelector(".navegacion")?.getBoundingClientRect();
  const abajo = (barra?.height ? Math.min(barra.top, window.innerHeight) : window.innerHeight) - bottom - 12;
  const arriba = top - 12;
  const alto = lista.offsetHeight;
  const sube = alto > abajo && arriba > abajo;
  if (sube) lista.dataset.arriba = "si";
  const cabe = sube ? arriba : abajo;
  if (alto > cabe) lista.style.maxHeight = `${Math.max(160, cabe)}px`;
}

/** Botón que abre una lista corta de opciones. Se cierra con Escape, al tocar fuera, al salir con Tab, al elegir o al cambiar de pantalla. */
export function Menu({
  boton,
  etiqueta,
  className = "u-boton",
  tipo,
  chico = false,
  lado = "derecha",
  children,
  dataPatty,
}: {
  /** Si es solo un texto, lleva su flechita. */
  boton: React.ReactNode;
  etiqueta: string;
  className?: string;
  tipo?: "primario" | "suave" | "liso";
  chico?: boolean;
  lado?: "derecha" | "izquierda";
  children: React.ReactNode;
  dataPatty?: string;
}) {
  const [abierto, setAbierto] = useState(false);
  const caja = useRef<HTMLSpanElement>(null);
  const disparador = useRef<HTMLButtonElement>(null);
  const lista = useRef<HTMLDivElement>(null);
  const id = useId();
  const ruta = usePathname();
  const [rutaAbierta, setRutaAbierta] = useState(ruta);
  if (abierto && rutaAbierta !== ruta) setAbierto(false);

  useLayoutEffect(() => {
    if (abierto && lista.current && disparador.current) acomodar(lista.current, disparador.current);
  }, [abierto]);

  useEffect(() => {
    if (!abierto) return;
    const fuera = (e: PointerEvent) => {
      if (!caja.current?.contains(e.target as Node)) setAbierto(false);
    };
    const tecla = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        // Dentro de una ventana, Escape cierra solo la lista y no también la ventana.
        e.preventDefault();
        setAbierto(false);
        disparador.current?.focus();
        return;
      }
      if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
      const opciones = [...(caja.current?.querySelectorAll<HTMLElement>(".u-menu-opcion:not(:disabled)") ?? [])];
      if (!opciones.length) return;
      e.preventDefault();
      const i = opciones.indexOf(document.activeElement as HTMLElement);
      const siguiente = e.key === "ArrowDown" ? (i + 1) % opciones.length : (i - 1 + opciones.length) % opciones.length;
      opciones[siguiente]?.focus();
    };
    document.addEventListener("pointerdown", fuera);
    document.addEventListener("keydown", tecla);
    return () => {
      document.removeEventListener("pointerdown", fuera);
      document.removeEventListener("keydown", tecla);
    };
  }, [abierto]);

  return (
    <span
      className="u-menu"
      ref={caja}
      onBlur={(e) => {
        // Se salió con Tab. Si el foco no pasó a ningún lado (se tocó algo que no lo recibe), decide `fuera`.
        if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) setAbierto(false);
      }}
    >
      <button
        ref={disparador}
        type="button"
        className={className}
        data-tipo={tipo}
        data-tamano={chico ? "chico" : undefined}
        aria-label={etiqueta}
        aria-expanded={abierto}
        aria-controls={id}
        data-patty={dataPatty}
        onClick={() => {
          setRutaAbierta(ruta);
          setAbierto((x) => !x);
        }}
      >
        {boton}
        {typeof boton === "string" && <IconoDesplegar tamano={16} />}
      </button>
      {abierto && (
        <div
          ref={lista}
          id={id}
          className="u-menu-caja"
          data-lado={lado}
          onClick={(e) => {
            if (!(e.target as HTMLElement).closest(".u-menu-opcion")) return;
            // La opción desaparece: el foco vuelve al botón, y ahí lo devuelve la ventana que se haya abierto. Si la opción ya lo llevó a
            // otro lado, no se le quita.
            const foco = document.activeElement;
            if (!foco || foco === document.body || caja.current?.contains(foco)) disparador.current?.focus();
            setAbierto(false);
          }}
        >
          {children}
        </div>
      )}
    </span>
  );
}

export function OpcionMenu({
  href,
  Icono,
  children,
  detalle,
  tono,
  fuera = false,
  sigue = false,
  puesta = false,
  alTocar,
  dataPatty,
}: {
  href?: string;
  Icono?: Icono;
  children: React.ReactNode;
  detalle?: React.ReactNode;
  tono?: "rojo";
  fuera?: boolean;
  /** Abre otra página del mismo menú (`MenuDeLista`): no lo cierra. */
  sigue?: boolean;
  /** Es la que ya tiene. */
  puesta?: boolean;
  alTocar?: () => void;
  dataPatty?: string;
}) {
  const dentro = (
    <>
      {Icono && <Icono tamano={19} />}
      <span className="u-menu-texto">
        {children}
        {detalle && <small>{detalle}</small>}
      </span>
      {sigue && (
        <span className="u-menu-sigue">
          <IconoFlecha tamano={15} />
        </span>
      )}
    </>
  );
  if (href && fuera)
    return (
      <a href={href} className="u-menu-opcion" data-tono={tono} target="_blank" rel="noreferrer" data-patty={dataPatty}>
        {dentro}
      </a>
    );
  return href ? (
    <Link href={href} className="u-menu-opcion" data-tono={tono} data-patty={dataPatty}>
      {dentro}
    </Link>
  ) : (
    <button type="button" className="u-menu-opcion" data-tono={tono} data-sigue={sigue ? "" : undefined} aria-current={puesta ? "true" : undefined} onClick={alTocar} data-patty={dataPatty}>
      {dentro}
    </button>
  );
}
