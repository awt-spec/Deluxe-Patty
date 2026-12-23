"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { barraArribaEnTelefono } from "@/lib/panel/barra";
import { IconoAgenda, IconoAgregar, IconoBuscar, IconoCampana, IconoCasa, IconoMenu, IconoPersonas, IconoReloj } from "../iconos";
import { abrirBuscador } from "./abrir-buscador";
import { Contador } from "./contadores";
import { Menu, OpcionMenu } from "./menu";
import { Tecla } from "./piezas";

/** Abre la hoja de avisos desde cualquier botón. */
export const abrirAvisos = () => window.dispatchEvent(new CustomEvent("abrir-avisos"));

/**
 * Barra de arriba, igual en todas las pantallas: buscar, crear y avisos. En el teléfono, además, el botón de "Todo" (todas las
 * secciones); dentro de un chat y en las pantallas de la asistente se esconde para dejarle el alto a la conversación.
 */
export function BarraSuperior() {
  const ruta = usePathname();
  return (
    <header className="u-barra" data-tel={barraArribaEnTelefono(ruta) ? undefined : "no"}>
      <Link href="/panel/mas" className="u-boton-icono u-barra-mas" aria-label="Todas las secciones" data-patty="nav-mas" aria-current={ruta.startsWith("/panel/mas") ? "page" : undefined}>
        <IconoMenu tamano={22} />
      </Link>
      <button type="button" className="u-barra-buscar" onClick={() => abrirBuscador()} aria-haspopup="dialog" aria-keyshortcuts="Control+K Meta+K" data-patty="nav-buscar">
        <IconoBuscar tamano={18} />
        <span className="u-barra-buscar-largo">Busca un cliente, una casa, una visita…</span>
        <span className="u-barra-buscar-corto">Buscar</span>
        <span className="u-barra-tecla" aria-hidden>
          <Tecla>Ctrl</Tecla> <Tecla>K</Tecla>
        </span>
      </button>
      <div className="u-barra-derecha">
        <Menu
          etiqueta="Crear algo nuevo"
          className="u-boton u-barra-nuevo"
          dataPatty="nav-nuevo"
          boton={
            <>
              <IconoAgregar tamano={18} />
              <span className="u-barra-nuevo-texto">Nuevo</span>
            </>
          }
        >
          <OpcionMenu href="/panel/clientes/nuevo" Icono={IconoPersonas} detalle="Alguien que no llegó por WhatsApp" dataPatty="nuevo-cliente">
            Cliente
          </OpcionMenu>
          <OpcionMenu href="/panel/agenda/nueva" Icono={IconoAgenda} detalle="Con un cliente y una casa" dataPatty="nuevo-visita">
            Visita
          </OpcionMenu>
          <OpcionMenu href="/panel/propiedades/nueva" Icono={IconoCasa} detalle="Contada con tus palabras o en ficha" dataPatty="nuevo-casa">
            Casa
          </OpcionMenu>
          <OpcionMenu href="/panel/agenda/bloquear" Icono={IconoReloj} detalle="Para que no te agenden encima" dataPatty="nuevo-apartar">
            Apartar tiempo
          </OpcionMenu>
        </Menu>
        <button
          type="button"
          className="u-boton-icono u-barra-avisos"
          onClick={abrirAvisos}
          aria-haspopup="dialog"
          data-patty="nav-avisos"
        >
          <IconoCampana tamano={21} />
          <span className="u-oculto">Avisos</span>
          <Contador clave="avisos" className="u-barra-numero" />
        </button>
      </div>
    </header>
  );
}
