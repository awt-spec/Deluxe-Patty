import type { Metadata } from "next";
import { telefonoBonito } from "@/lib/crm/perfil";
import { todas } from "@/lib/datos/todas";
import { sesionConCorredor } from "@/lib/panel/sesion";
import { Cabecera, Pagina, Tarjeta } from "../../ui/piezas";
import { FormularioCliente } from "./formulario";

// Agregar un cliente en su propia pantalla: aquí llegan el menú «Nuevo», la búsqueda y la asistente. Es el mismo formulario de la lista.

export const metadata: Metadata = { title: "Agregar cliente" };

export default async function NuevoCliente() {
  const { supabase, corredor } = await sesionConCorredor();
  const clientes = await todas<{ id: string; nombre: string | null; telefono: string }>("nuevo_clientes", (desde, hasta) =>
    supabase.from("contactos").select("id, nombre, telefono").eq("corredor_id", corredor.id).eq("es_corredor", false).order("id").range(desde, hasta),
  );
  return (
    <Pagina>
      <Cabecera titulo="Agregar cliente" apoyo="Para alguien que no te escribió por WhatsApp." migas={[{ texto: "Clientes", href: "/panel/clientes" }, { texto: "Agregar cliente" }]} />
      <Tarjeta className="u-clientes-nuevo">
        <FormularioCliente clientes={clientes.map((c) => ({ ...c, nombre: c.nombre?.trim() || telefonoBonito(c.telefono) }))} />
      </Tarjeta>
    </Pagina>
  );
}
