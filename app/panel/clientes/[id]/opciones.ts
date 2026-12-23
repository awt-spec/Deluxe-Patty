// Lo que se elige en la ficha de un cliente. Puro: lo leen la página y el navegador.

/** Las pestañas en el teléfono (`?ver=`). En la computadora se ve todo a la vez. */
export const VISTAS = [
  { id: "resumen", nombre: "Resumen" },
  { id: "historia", nombre: "Historia" },
  { id: "casas", nombre: "Casas" },
] as const;
export type Vista = (typeof VISTAS)[number]["id"];

export const leerVista = (v: unknown): Vista => VISTAS.find((x) => x.id === v)?.id ?? "resumen";

/** Para cuándo se vuelve a hablar con alguien: las mismas en toda la ficha y en la lista. */
export const DIAS = [
  { valor: "1", nombre: "Mañana" },
  { valor: "3", nombre: "En 3 días" },
  { valor: "7", nombre: "En una semana" },
];

export const TIPOS_CASA = ["casa", "apartamento", "lote", "local", "oficina", "finca"].map((valor) => ({ valor, nombre: valor.charAt(0).toUpperCase() + valor.slice(1) }));
