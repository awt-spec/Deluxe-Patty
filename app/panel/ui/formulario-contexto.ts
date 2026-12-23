"use client";

import { createContext } from "react";

export interface EstadoFormularioU {
  pendiente: boolean;
  /** Lo que se mandó, para que solo el botón tocado diga "Guardando…". */
  datos: FormData | null;
  error: { texto: string; campo?: string; seguir?: string; enlace?: { href: string; texto: string }; recargar?: boolean } | null;
  /** Ya está corrigiendo el campo del error: su motivo deja de verse. */
  corrigiendo?: boolean;
  /** Para los campos que cambian sin escribir (elegir de una lista). */
  corregir?: (campo: string) => void;
}

export const ContextoFormulario = createContext<EstadoFormularioU>({ pendiente: false, datos: null, error: null });

/** El motivo que va al lado de ese campo; lo que pide una respuesta sale al pie del formulario. */
export const motivoDe = ({ error, corrigiendo }: EstadoFormularioU, campo: string) =>
  error?.campo === campo && !error.seguir && !error.enlace && !corrigiendo ? error.texto : null;
