import { NextResponse } from "next/server";
import type { Busca } from "@/lib/crm/perfil";
import { MAX_FOTOS_PROPUESTA, casasParaCliente, casasQueConoce, chatParaEscribir, fotosOriginalesEnOrden, type CasaPropuesta, type YaConoce } from "@/lib/crm/propuestas";
import { todas } from "@/lib/datos/todas";
import { ErrorDatos } from "@/lib/monitoreo/errores";
import { esCodigo, uno } from "@/lib/panel/chat";
import { ventanaDe, type VentanaChat } from "@/lib/panel/chat-reglas";
import { leerMarcasDeCasas } from "@/lib/panel/marcas-de-casas";
import { sesionConCorredor } from "@/lib/panel/sesion";
import { createAdminClient } from "@/lib/supabase/admin";

export interface ClienteParaMandar {
  id: string;
  nombre: string | null;
  telefono: string;
  etapa: string;
  leSirve: boolean;
  porque: string[];
  /** Por qué ya la conoce; null si no. */
  ya: YaConoce | null;
  mensaje: string;
  ventana: Pick<VentanaChat, "abierta" | "dice">;
}

export interface ParaMandarCasa {
  /** Cuántas fotos originales salen con el mensaje. */
  fotos: number;
  clientes: ClienteParaMandar[];
}

interface FilaCliente {
  id: string;
  nombre: string | null;
  telefono: string;
  etapa: string;
  busca: Busca | null;
  propiedad_interes_id: string | null;
  citas: { propiedad_id: string | null }[];
  anuncios_e24: { propiedad_id: string } | { propiedad_id: string }[] | null;
  /** Solo las ofertas de su Historia: quien ya ofreció por esta casa la conoce aunque hoy mire otra. */
  actividades: { texto: string }[];
  conversaciones: { estado: string; ultimo_mensaje_cliente_at: string | null }[];
}
const CLIENTE =
  "id, nombre, telefono, etapa, busca, propiedad_interes_id, citas(propiedad_id), anuncios_e24(propiedad_id), actividades(texto), conversaciones(estado, ultimo_mensaje_cliente_at)";

const noExiste = () => NextResponse.json({ error: "no_existe" }, { status: 404 });

// Lo que necesita la ventana «Mandársela a un cliente» (mandar.tsx): a quién, con su mensaje ya armado y si WhatsApp deja escribirle
// desde aquí. Se pide al tocar el botón, para no leer a todos los clientes cada vez que se abre una casa.
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!esCodigo(id)) return noExiste();
  const { supabase, corredor } = await sesionConCorredor();
  const ahora = new Date();
  const [casa, filas, { propuestas }] = await Promise.all([
    supabase
      .from("propiedades")
      .select("id, codigo, titulo, tipo, operacion, precio, moneda, zona, canton, habitaciones, banos, estado, created_at, fotos")
      .eq("corredor_id", corredor.id)
      .eq("id", id)
      .maybeSingle(),
    todas<FilaCliente>("leer_clientes_para_mandar", (de, a) =>
      supabase.from("contactos").select(CLIENTE).eq("corredor_id", corredor.id).eq("es_corredor", false).eq("actividades.tipo", "oferta").order("id").range(de, a),
    ),
    leerMarcasDeCasas(createAdminClient(), corredor.id),
  ]);
  if (casa.error) throw new ErrorDatos("leer_casa_para_mandar", casa.error.code, "");
  if (!casa.data) return noExiste();
  const originales = fotosOriginalesEnOrden(casa.data.fotos);
  const suya = { ...(casa.data as unknown as CasaPropuesta), foto: originales[0] ?? null, fotos: originales.length };

  const clientes = filas.map(({ propiedad_interes_id, citas, anuncios_e24, actividades, conversaciones, ...c }): ClienteParaMandar => {
    const ultimo = chatParaEscribir(conversaciones)?.ultimo_mensaje_cliente_at ?? null;
    const [x] = casasParaCliente({
      casas: [suya],
      cliente: { ...c, ultimo_mensaje_cliente_at: ultimo },
      conoce: casasQueConoce({ propiedad_interes_id, citas, anuncio: uno(anuncios_e24), ofertas: actividades.map((a) => a.texto) }, [suya]),
      ...propuestas,
      corredor,
      ahora,
    });
    const { abierta, dice } = ventanaDe(ultimo, ahora, corredor.zona_horaria);
    return { id: c.id, nombre: c.nombre, telefono: c.telefono, etapa: c.etapa, leSirve: !!x?.leSirve, porque: x?.porque ?? [], ya: x?.ya ?? null, mensaje: x?.mensaje ?? "", ventana: { abierta, dice } };
  });
  return NextResponse.json({ fotos: Math.min(originales.length, MAX_FOTOS_PROPUESTA), clientes } satisfies ParaMandarCasa, { headers: { "Cache-Control": "private, no-store" } });
}
