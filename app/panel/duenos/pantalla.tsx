"use client";

import { useCallback, useState } from "react";
import type { EstadoEnergia } from "@/lib/ia/energia";
import type { DelServidor } from "@/lib/panel/extension-instalar";
import { miles } from "@/lib/panel/formato-panel";
import { Aviso } from "../aviso";
import { IconoCerrar, IconoPantalla, IconoPersonas } from "../iconos";
import { suavidad } from "../redes/navegador";
import { Menu, OpcionMenu } from "../ui/menu";
import { Cabecera, Columna, Rejilla } from "../ui/piezas";
import { BotonBuscador, EstadoBuscador, ProveedorBuscador, type UltimaBusqueda } from "./buscador";
import { CifrasDeDuenos } from "./cifras";
import { ProveedorDuenos } from "./contexto";
import type { DatosPantalla } from "./datos-pantalla";
import { useDireccion } from "./direccion";
import { FichaDueno } from "./ficha";
import type { MarcaTarjeta } from "./fotos";
import { HablarHoy } from "./hablar-hoy";
import { ListaDeDuenos } from "./lista";
import { LoQuePiden } from "./piden";

// Dueños directos, ya en el navegador: cambiar de etapa, abrir una ficha o seguir una cifra no le pregunta nada al servidor y no mueve
// la pantalla. Lo que se mira queda en la dirección (direccion.ts).

const RUTA = "/panel/duenos";

export function PantallaDuenos({
  datos,
  ahora,
  zona,
  mes,
  corredor,
  asistente,
  demo,
  marca,
  extension,
  version,
  ultima,
  energia,
  aviso,
  children,
}: {
  datos: DatosPantalla;
  /** Momento de la carga en el servidor, para que el primer dibujo y el del navegador coincidan. */
  ahora: number;
  zona: string;
  /** "diciembre". */
  mes: string;
  corredor: string;
  asistente: string;
  demo: boolean;
  marca: MarcaTarjeta;
  extension: DelServidor;
  version: string;
  ultima: UltimaBusqueda;
  energia: EstadoEnergia | null;
  aviso?: string;
  /** Cómo busca los dueños, al pie. */
  children: React.ReactNode;
}) {
  const { lista, tablero, abierta, vuelta, abrir, cerrar, mirar } = useDireccion();
  const [aMensajes, setAMensajes] = useState<string | null>(null);
  const abrirFicha = useCallback(
    (id: string) => {
      setAMensajes(null);
      abrir(id);
    },
    [abrir],
  );

  /** Los enlaces a esta misma pantalla y las filas se resuelven aquí, antes de que nadie más los atienda. */
  const alTocar = (e: React.MouseEvent) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const tocado = e.target as Element;
    const enlace = tocado.closest<HTMLAnchorElement>("a[href]");
    // La fila entera abre la ficha, salvo que se toque algo que ya hace lo suyo o se esté copiando texto.
    const libre = !tocado.closest("a, button, input, select, label, summary, .u-menu-caja") && !window.getSelection()?.toString();
    const abre = enlace?.dataset.dueno ? enlace : libre ? tocado.closest(".u-tabla-fila, .u-duenos-tarjeta")?.querySelector<HTMLElement>("[data-dueno]") : null;
    if (abre?.dataset.dueno) {
      e.preventDefault();
      e.stopPropagation();
      setAMensajes(abre.dataset.ir === "mensajes" ? abre.dataset.dueno : null);
      abrir(abre.dataset.dueno);
      return;
    }
    if (!enlace || enlace.target === "_blank") return;
    const u = new URL(enlace.href);
    if (u.origin !== window.location.origin || u.pathname !== RUTA || u.hash || u.searchParams.has("buscar")) return;
    e.preventDefault();
    if (enlace.dataset.etapa !== undefined) return mirar({ etapa: enlace.dataset.etapa || null });
    if (enlace.closest(".u-segmento")) return mirar({ vista: u.searchParams.get("vista") });
    // Una cifra o un pedido abren justo lo que cuentan: sin los filtros que hubiera puestos, y con la lista a la vista.
    mirar(Object.fromEntries(u.searchParams), true);
    requestAnimationFrame(() => {
      const caja = document.getElementById("duenos-lista");
      caja?.scrollIntoView({ block: "start", behavior: suavidad() });
      // Con el teclado o un lector de pantalla se sigue desde la lista, no desde la cifra.
      const titulo = caja?.querySelector<HTMLElement>(".u-tarjeta-titulo");
      if (titulo) titulo.tabIndex = -1;
      titulo?.focus({ preventScroll: true });
    });
  };

  const { cifras } = datos;
  const sinNadie = datos.duenos.length === 0;
  return (
    <ProveedorDuenos duenos={datos.duenos} ahora={ahora} zona={zona} asistente={asistente} marca={marca} abrir={abrirFicha} cerrar={cerrar}>
      <ProveedorBuscador servidor={extension} version={version} demo={demo} corredor={corredor} asistente={asistente}>
        <div className="u-duenos-todo" onClickCapture={alTocar}>
          <Cabecera
            titulo="Dueños directos"
            apoyo={["Casas de otros que podrías representar", cifras.porEscribir > 0 && `${miles(cifras.porEscribir)} por escribirles`].filter(Boolean).join(" · ")}
            acciones={
              <>
                <span className="u-solo-pc">
                  <BotonBuscador />
                </span>
                <Menu boton="Más" etiqueta="Más de dueños directos">
                  <OpcionMenu href={`${RUTA}/corredores`} Icono={IconoPersonas} detalle="Sus anuncios no salen en la búsqueda">
                    Corredores conocidos
                  </OpcionMenu>
                  {/* Enlace normal: esa pantalla tiene que cargarse entera para que entre la extensión. */}
                  <a href={`${RUTA}/extension`} className="u-menu-opcion">
                    <IconoPantalla tamano={19} />
                    <span className="u-menu-texto">La extensión</span>
                  </a>
                  <OpcionMenu href={`${RUTA}?etapa=descartado`} Icono={IconoCerrar}>
                    Ver descartados
                  </OpcionMenu>
                </Menu>
              </>
            }
          />
          <Aviso texto={aviso} />
          <div className="u-duenos-estado">
            <EstadoBuscador ultima={ultima} energia={energia} ahora={ahora} zona={zona} />
          </div>
          {sinNadie ? (
            <LoQuePiden piden={datos.piden} />
          ) : datos.piden?.pedidos.length === 0 ? (
            // Nada que conseguir: su lugar lo toman las cifras y la lista queda más arriba.
            <Rejilla columnas="ancha" igual className="u-duenos-arriba">
              <HablarHoy hoy={datos.hoy} />
              <Columna className="u-duenos-lado">
                <CifrasDeDuenos c={cifras} mes={mes} />
                <LoQuePiden piden={datos.piden} />
              </Columna>
            </Rejilla>
          ) : (
            <>
              <Rejilla columnas="ancha" igual className="u-duenos-arriba">
                <HablarHoy hoy={datos.hoy} />
                <LoQuePiden piden={datos.piden} />
              </Rejilla>
              <CifrasDeDuenos c={cifras} mes={mes} />
            </>
          )}
          <ListaDeDuenos embudo={datos.embudo} lista={lista} tablero={tablero} vuelta={vuelta} />
          {children}
        </div>
        <FichaDueno id={abierta} aMensajes={abierta !== null && aMensajes?.toLowerCase() === abierta} alCerrar={cerrar} />
      </ProveedorBuscador>
    </ProveedorDuenos>
  );
}
