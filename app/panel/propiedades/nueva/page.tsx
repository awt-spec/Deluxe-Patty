import type { Metadata } from "next";
import Link from "next/link";
import { normalizarZona } from "@/lib/agenda/zonas";
import { ErrorDatos } from "@/lib/monitoreo/errores";
import { siguienteCodigo } from "@/lib/panel/formularios";
import { sesionConCorredor } from "@/lib/panel/sesion";
import { nuevoEnvio } from "@/lib/panel/una-vez";
import { IconoChats, IconoDocumento, IconoLapiz } from "../../iconos";
import { Cabecera, Pagina } from "../../ui/piezas";
import { Alta, EmpezarDeNuevo, type ModoAlta } from "./alta";
import { RecienAgregada } from "./recien-agregada";
import "./nueva.css";

export const metadata: Metadata = { title: "Agregar casa" };
// Cada mensaje que se entiende con IA y la ficha en PDF pueden tardar.
export const maxDuration = 300;

const RUTA = "/panel/propiedades/nueva";
const ENTRADAS: { modo: ModoAlta; nombre: string; detalle: string; href: string; Icono: typeof IconoChats; dataPatty: string }[] = [
  { modo: "contar", nombre: "Contarla", detalle: "Con tus palabras o con la voz", href: RUTA, Icono: IconoChats, dataPatty: "casa-nueva-contar" },
  { modo: "pegar", nombre: "Pegar un texto", detalle: "De un anuncio, un mensaje o un correo", href: `${RUTA}?modo=texto`, Icono: IconoDocumento, dataPatty: "casa-nueva-pegar-texto" },
  { modo: "llenar", nombre: "Llenar la ficha", detalle: "Dato por dato", href: `${RUTA}?formulario=1`, Icono: IconoLapiz, dataPatty: "casa-nueva-llenar" },
];

/** Las zonas donde más casas tiene: se le ofrecen para tocarlas. */
function zonasMasUsadas(casas: { zona: string | null }[], base: string | null | undefined): string[] {
  const veces = new Map<string, number>();
  for (const { zona } of casas) if (zona) veces.set(normalizarZona(zona), (veces.get(normalizarZona(zona)) ?? 0) + 1);
  const suyas = [...veces].sort((a, b) => b[1] - a[1]).map(([z]) => z);
  return [...new Set([...suyas, ...(base ? [normalizarZona(base)] : [])])].slice(0, 5);
}

export default async function AgregarCasa({ searchParams }: { searchParams: Promise<{ formulario?: string; modo?: string; lista?: string }> }) {
  const { formulario, modo: pedido, lista } = await searchParams;
  const { supabase, corredor } = await sesionConCorredor();
  if (lista) return <RecienAgregada id={lista} />;

  const { data, error } = await supabase.from("propiedades").select("codigo, zona").eq("corredor_id", corredor.id);
  if (error) throw new ErrorDatos("leer_casas", error.code, "");
  const casas = data as { codigo: string; zona: string | null }[];
  const codigo = siguienteCodigo(casas.map((c) => c.codigo));
  const modo: ModoAlta = formulario === "1" ? "llenar" : pedido === "texto" ? "pegar" : "contar";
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
      <nav className="u-casanueva-entradas" aria-label="Cómo agregarla">
        {ENTRADAS.map((e) => (
          <Link key={e.modo} href={e.href} scroll={false} className="u-casanueva-forma" aria-current={e.modo === modo ? "page" : undefined} data-patty={e.dataPatty}>
            <span className="u-casanueva-forma-icono" aria-hidden>
              <e.Icono tamano={18} />
            </span>
            <span className="u-casanueva-forma-texto">
              <span className="u-casanueva-forma-nombre">{e.nombre}</span>
              <span className="u-casanueva-forma-detalle">{e.detalle}</span>
            </span>
          </Link>
        ))}
      </nav>
      <Alta
        corredorId={corredor.id}
        asistente={corredor.nombre_asistente ?? "Patty"}
        codigo={codigo}
        zonas={zonasMasUsadas(casas, corredor.zona_base)}
        modo={modo}
        envio={nuevoEnvio()}
        demo={corredor.activo === false}
      />
    </Pagina>
  );
}
