"use client";

import { createContext } from "react";

export interface EstadoFormularioU {
  pendiente: boolean;
  /** Lo que se mandó, para que solo el botón tocado diga "Guardando…". */
  datos: FormData | null;
  error: { texto: string; campo?: string; seguir?: string; enlace?: { href: string; texto: string } } | null;
}

export const ContextoFormulario = createContext<EstadoFormularioU>({ pendiente: false, datos: null, error: null });
