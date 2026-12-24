import { PERIODOS_RESULTADOS, type Tipo } from "@/lib/crm/resultados";
import { PERIODOS, type Periodo } from "@/lib/panel/periodos";
import { EnlaceRapido } from "../ui/enlace-rapido";
import { Opcion } from "./opcion";

// De qué se habla en toda la pantalla: cuándo y si son ventas o alquileres. Queda en la dirección, para volver con "Atrás" o
// guardarla. En el teléfono cada tira se desliza de lado.

const TIPOS: { valor: Tipo; nombre: string }[] = [
  { valor: "todos", nombre: "Ventas y alquileres" },
  { valor: "ventas", nombre: "Ventas" },
  { valor: "alquileres", nombre: "Alquileres" },
];

/** Lo que va detrás de "/panel/negocio" (y de sus descargas): "?periodo=anio&tipo=ventas". Lo de siempre no se escribe. */
export function filtroEnDireccion(periodo: Periodo, tipo: Tipo): string {
  const u = new URLSearchParams();
  if (periodo !== "mes") u.set("periodo", periodo);
  if (tipo !== "todos") u.set("tipo", tipo);
  const texto = u.toString();
  return texto && `?${texto}`;
}
export const enlaceResultados = (periodo: Periodo, tipo: Tipo) => `/panel/negocio${filtroEnDireccion(periodo, tipo)}`;

function Tira({ etiqueta, dataPatty, opciones }: { etiqueta: string; dataPatty: string; opciones: { valor: string; nombre: string; href: string; elegida: boolean }[] }) {
  return (
    // `data-desliza` lo pone app/panel/tiras.tsx por fuera de React, a veces antes de que esta parte termine de cargar.
    <nav className="u-segmento u-resultados-tira tira-desliza" aria-label={etiqueta} data-patty={dataPatty} suppressHydrationWarning>
      {opciones.map((o) => (
        <EnlaceRapido key={o.valor} href={o.href} className="u-segmento-opcion" aria-current={o.elegida ? "page" : undefined} scroll={false}>
          <Opcion>{o.nombre}</Opcion>
        </EnlaceRapido>
      ))}
    </nav>
  );
}

export function Filtros({ periodo, tipo }: { periodo: Periodo; tipo: Tipo }) {
  return (
    <div className="u-resultados-filtros">
      <Tira
        etiqueta="Periodo"
        dataPatty="resultados-periodo"
        opciones={PERIODOS.filter((p) => (PERIODOS_RESULTADOS as readonly Periodo[]).includes(p.valor)).map((p) => ({ valor: p.valor, nombre: p.nombre, href: enlaceResultados(p.valor, tipo), elegida: p.valor === periodo }))}
      />
      <Tira etiqueta="Ventas o alquileres" dataPatty="resultados-tipo" opciones={TIPOS.map((t) => ({ ...t, href: enlaceResultados(periodo, t.valor), elegida: t.valor === tipo }))} />
    </div>
  );
}
