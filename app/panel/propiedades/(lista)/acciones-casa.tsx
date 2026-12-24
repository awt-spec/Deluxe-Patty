"use client";

import { createContext, use, useCallback, useMemo, useState } from "react";
import type { Casa } from "@/lib/crm/casas";
import { useAccion } from "../../ui/usar-accion";
import { DialogoPausar, DialogoReactivar, HojaPrecio, HojaReservar, HojaVender } from "../ciclo";
import { deshacerCiclo, reactivarCasa } from "../ciclo-acciones";
import { MenuCasa, type MenuAbierto } from "./menu-casa";

// Lo que se puede hacer con una casa sin salir de la lista: el menú de su fila y las ventanas que abre. Se dibujan una sola vez para
// toda la pantalla; la tabla y las fichas solo dicen con cuál.

export type Ventana = "vender" | "reservar" | "pausar" | "reactivar" | "precio";

interface AccionesDeCasa {
  /** El menú, junto al botón que se tocó. */
  menu: (c: Casa, boton: HTMLElement) => void;
  abrir: (cual: Ventana, c: Casa) => void;
  /** Una pausada vuelve a estar en oferta con un toque, y se puede deshacer. */
  reactivar: (c: Casa) => void;
  ocupado: boolean;
}

const Contexto = createContext<AccionesDeCasa | null>(null);

export function useAccionesDeCasa(): AccionesDeCasa {
  const acciones = use(Contexto);
  if (!acciones) throw new Error("useAccionesDeCasa va dentro de <AccionesDeCasas>");
  return acciones;
}

export function AccionesDeCasas({ casas, zona, children }: { casas: Casa[]; /** Para saber qué día es hoy. */ zona: string; children: React.ReactNode }) {
  const [menu, setMenu] = useState<MenuAbierto | null>(null);
  // Al cerrarla la casa se queda puesta: la ventana se cierra ella sola y el foco vuelve al botón de su fila.
  const [ventana, setVentana] = useState<{ cual: Ventana; casa: Casa; abierta: boolean } | null>(null);
  const { hacer, ocupado } = useAccion();
  // La lista se pone al día con el menú abierto (recién se hizo o se deshizo algo): que ofrezca lo de ahora y siga junto a su botón.
  const delMenu = useMemo(() => menu && { ...menu, casa: casas.find((c) => c.id === menu.casa.id) ?? menu.casa }, [menu, casas]);

  const abrir = useCallback<AccionesDeCasa["abrir"]>((cual, casa) => setVentana({ cual, casa, abierta: true }), []);
  const cerrar = useCallback(() => setVentana((v) => v && { ...v, abierta: false }), []);
  const cerrarMenu = useCallback(() => setMenu(null), []);
  const acciones = useMemo<AccionesDeCasa>(
    () => ({
      menu: (casa, boton) => setMenu({ casa, boton }),
      abrir,
      reactivar: (c) => hacer(reactivarCasa, { id: c.id }, { alDeshacer: deshacerCiclo }),
      ocupado,
    }),
    [abrir, hacer, ocupado],
  );

  const laVentana = (cual: Ventana) => ({ casa: ventana!.casa, abierta: ventana!.abierta && ventana!.cual === cual, alCerrar: cerrar });
  return (
    <Contexto value={acciones}>
      {children}
      <MenuCasa abierto={delMenu} alCerrar={cerrarMenu} acciones={acciones} />
      {ventana && (
        <>
          <HojaVender {...laVentana("vender")} zona={zona} />
          <HojaReservar {...laVentana("reservar")} zona={zona} />
          <DialogoPausar {...laVentana("pausar")} />
          <DialogoReactivar {...laVentana("reactivar")} />
          <HojaPrecio {...laVentana("precio")} />
        </>
      )}
    </Contexto>
  );
}
