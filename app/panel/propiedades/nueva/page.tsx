import type { Metadata } from "next";
import { normalizarZona } from "@/lib/agenda/zonas";
import { ErrorDatos } from "@/lib/monitoreo/errores";
import { siguienteCodigo } from "@/lib/panel/formularios";
import { sesionConCorredor } from "@/lib/panel/sesion";
import { nuevoEnvio } from "@/lib/panel/una-vez";
import { Cabecera, Pagina } from "../../ui/piezas";
import { Alta, EmpezarDeNuevo } from "./alta";
import { Entradas } from "./entradas";
import { RecienAgregada } from "./recien-agregada";
import "./nueva.css";

export const metadata: Metadata = { title: "Agregar casa" };
// Cada mensaje que se entiende con IA y la ficha en PDF pueden tardar.
export const maxDuration = 300;

/** Las zonas donde más casas tiene: se le ofrecen para tocarlas. */
function zonasMasUsadas(casas: { zona: string | null }[], base: string | null | undefined): string[] {
  const veces = new Map<string, number>();
  for (const { zona } of casas) if (zona) veces.set(normalizarZona(zona), (veces.get(normalizarZona(zona)) ?? 0) + 1);
  const suyas = [...veces].sort((a, b) => b[1] - a[1]).map(([z]) => z);
  return [...new Set([...suyas, ...(base ? [normalizarZona(base)] : [])])].slice(0, 5);
}

export default async function AgregarCasa({ searchParams }: { searchParams: Promise<{ lista?: string }> }) {
  const { lista } = await searchParams;
  const { supabase, corredor } = await sesionConCorredor();
  if (lista) return <RecienAgregada id={lista} />;

  const { data, error } = await supabase.from("propiedades").select("codigo, zona").eq("corredor_id", corredor.id);
  if (error) throw new ErrorDatos("leer_casas", error.code, "");
  const casas = data as { codigo: string; zona: string | null }[];
  const codigo = siguienteCodigo(casas.map((c) => c.codigo));
  return (
    <Pagina className="u-casanueva">
      <Cabecera
        titulo="Agregar casa"
        migas={[{ texto: "Mis casas", href: "/panel/propiedades" }, { texto: "Agregar casa" }]}
        apoyo={casas.length ? `Va a ser la ${casas.length + 1}.ª de tu lista: ${codigo}` : `La primera de tu lista: ${codigo}`}
        // En el teléfono está dentro de la ficha: aquí empujaría la conversación hacia abajo.
        acciones={
          <span className="u-solo-pc">
            <EmpezarDeNuevo corredorId={corredor.id} />
          </span>
        }
      />
      <Entradas />
      <Alta
        corredorId={corredor.id}
        asistente={corredor.nombre_asistente ?? "Patty"}
        codigo={codigo}
        zonas={zonasMasUsadas(casas, corredor.zona_base)}
        envio={nuevoEnvio()}
        demo={corredor.activo === false}
      />
    </Pagina>
  );
}
