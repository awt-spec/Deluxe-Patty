"use client";

import { useState } from "react";
import { Tabla, type PropsTabla } from "../../ui/tabla";

/** La lista, con su buscador y su filtro. Lo que ya salió se queda: si se fuera al quitar a uno, los renglones saltarían. */
export function ListaConocidos({ buscar, filtros, ...resto }: PropsTabla) {
  const [barra, setBarra] = useState({ buscar, filtros });
  if ((buscar && !barra.buscar) || (filtros && !barra.filtros)) setBarra({ buscar: barra.buscar ?? buscar, filtros: barra.filtros ?? filtros });
  return <Tabla {...resto} {...barra} />;
}
