"use client";

import { createContext } from "react";

/** Lo que el resumen del cliente le pide al chat que lo rodea. `null`: que ella busque cuál. */
export const ContextoChat = createContext<{ mandarCasa: (casa: string | null) => void }>({ mandarCasa: () => {} });
