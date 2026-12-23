import type { Metadata } from "next";
import Link from "next/link";
import manifiesto from "@/extension/manifest.json";
import { fechaLocal } from "@/lib/agenda/tiempo";
import { ultimaConocida } from "@/lib/panel/duenos-busqueda";
import { energiaDelCorredor } from "@/lib/panel/energia";
import { duenosDeLaUltima } from "@/lib/panel/extension-hero";
import { nombreMes } from "@/lib/panel/periodos";
import { sesionConCorredor } from "@/lib/panel/sesion";
import { Pagina, Plegable } from "../ui/piezas";
import { datosPantalla } from "./datos-pantalla";
import { estadoDelServidor } from "./estado-servidor";
import type { MarcaTarjeta } from "./fotos";
import { PantallaDuenos } from "./pantalla";
import "./duenos-nuevo.css";

export const metadata: Metadata = { title: "Dueños directos" };

// Dueños directos: casas que venden sus dueños, encontradas en Encuentra24. A quién hablarle hoy, qué piden los clientes que falta
// conseguir y la lista por etapas, hasta pasarlas a Mis casas. La asistente nunca les escribe: los mensajes los manda el corredor.

const E24 = "https://www.encuentra24.com/costa-rica-es";

export default async function Duenos({ searchParams }: { searchParams: Promise<{ aviso?: string }> }) {
  const { aviso } = await searchParams;
  const { supabase, corredor } = await sesionConCorredor();
  const ahora = new Date();
  const [datos, extension, energia, marca] = await Promise.all([
    datosPantalla(supabase, corredor, ahora),
    estadoDelServidor({ supabase, corredor }),
    corredor.activo === false ? null : energiaDelCorredor(corredor.id),
    marcaTarjeta(supabase, corredor),
  ]);
  const creados = datos.duenos.map((d) => d.creadoAt);
  const en = ultimaConocida(extension.ultimaBusqueda, creados);
  const zona = corredor.zona_horaria;
  return (
    <Pagina className="u-duenos">
      <PantallaDuenos
        datos={datos}
        ahora={ahora.getTime()}
        zona={zona}
        mes={nombreMes(fechaLocal(ahora, zona).mes)}
        corredor={extension.corredor}
        asistente={extension.asistente}
        demo={extension.demo}
        marca={marca}
        extension={{ conectada: extension.conectada, ultimaBusquedaDias: extension.ultimaBusquedaDias }}
        version={manifiesto.version}
        ultima={{ en, duenos: duenosDeLaUltima(creados, en) }}
        energia={energia}
        aviso={aviso}
      >
        <Plegable titulo="¿Cómo busca los dueños?" className="u-duenos-como">
          <p className="u-duenos-como-texto">
            La extensión abre Encuentra24 en una pestaña de tu Chrome, lee los anuncios de tus zonas y aquí aparecen los dueños. Busca a tu ritmo, como lo harías tú: lee cada página, hace pausas y
            no abre más de una pestaña. Si Encuentra24 te pide confirmar que eres tú, se detiene y te avisa.
          </p>
          <p className="u-duenos-como-texto">
            Busca sola una vez por semana mientras Chrome esté abierto. La puedes pausar o detener desde la pestaña, el panel de la extensión o aquí. Los anuncios de los corredores que conoces no
            aparecen.
          </p>
          <p className="u-duenos-como-enlaces">
            <Link href="/panel/duenos/corredores" className="u-enlace" data-patty="duenos-corredores">
              Corredores conocidos
            </Link>
            <a href="/panel/duenos/extension" className="u-enlace">
              La instalación, paso a paso
            </a>
            <a href={E24} target="_blank" rel="noreferrer" className="u-enlace" data-patty="duenos-abrir-e24">
              Abrir Encuentra24
            </a>
          </p>
        </Plegable>
      </PantallaDuenos>
    </Pagina>
  );
}

type Sesion = Awaited<ReturnType<typeof sesionConCorredor>>;

/** Nombre, colores y logo del corredor para «Así se vería en tu Instagram» (como la lámina de Patty). */
async function marcaTarjeta(supabase: Sesion["supabase"], corredor: Sesion["corredor"]): Promise<MarcaTarjeta> {
  const marca = corredor.marca ?? null;
  let logo: string | null = null;
  const archivo = marca?.logoSobreProfundo ?? null;
  if (archivo && /^https:\/\//.test(archivo)) logo = archivo;
  else if (archivo) {
    const { data } = await supabase.from("corredores").select("slug").eq("id", corredor.id).maybeSingle();
    if (data?.slug) logo = `/marca/${data.slug as string}/logo`;
  }
  return {
    nombre: marca?.nombre ?? corredor.nombre,
    logo,
    colores: marca?.colores ?? { principal: "#008069", profundo: "#111b21", base: "#ffffff" },
  };
}
