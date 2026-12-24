import type { Moneda } from "@/lib/crm/dinero";
import { Columna, Dato, Datos, Tarjeta } from "../ui/piezas";
import { fallo, type PropsSeccion } from "./datos";
import { FormularioComision, FormularioContacto, type CasaDeEjemplo } from "./formularios";

const COLORES = [
  ["principal", "Principal"],
  ["soporte", "De apoyo"],
  ["profundo", "Oscuro"],
  ["base", "De fondo"],
] as const;

export async function SeccionNegocio({ sesion: { supabase, corredor } }: PropsSeccion) {
  // La casa en venta más nueva, para que el ejemplo de la comisión sea con algo suyo.
  const { data, error } = await supabase
    .from("propiedades")
    .select("titulo, precio, moneda")
    .eq("corredor_id", corredor.id)
    .eq("estado", "activa")
    .eq("operacion", "venta")
    .gt("precio", 0)
    .order("created_at", { ascending: false })
    .limit(1);
  fallo("casa_de_ejemplo", corredor.id, error);
  const nueva = data?.[0] as { titulo: string; precio: number; moneda: Moneda } | undefined;
  const casa: CasaDeEjemplo | null = nueva ? { titulo: nueva.titulo, precio: Number(nueva.precio), moneda: nueva.moneda } : null;
  const marca = corredor.marca;
  return (
    <div className="u-ajustes-columnas">
      <Columna>
        <Tarjeta titulo="Tu comisión en ventas" pie="En un alquiler se calcula un mes de renta. Al cerrar escribes lo que cobraste de verdad.">
          <FormularioComision pct={Number(corredor.comision_pct ?? 5)} casa={casa} />
        </Tarjeta>
        <Tarjeta titulo="Tu nombre con los clientes">
          <FormularioContacto nombre={corredor.nombre_contacto} />
        </Tarjeta>
      </Columna>
      <Columna>
        <Tarjeta titulo="Tu marca" pie="Para cambiar el logo, los colores o el nombre, pídeselo a soporte.">
          {marca?.logoSobreProfundo && corredor.slug && (
            <span className="u-ajustes-logo" style={{ background: marca.fondoLogo ?? marca.colores.profundo }}>
              {/* eslint-disable-next-line @next/next/no-img-element -- lo sirve el propio panel (/marca/<slug>/logo), ya del tamaño justo. */}
              <img src={`/marca/${corredor.slug}/logo`} alt={`Logo de ${marca.nombre}`} />
            </span>
          )}
          <Datos columnas={2}>
            <Dato nombre="Nombre">{marca?.nombre ?? corredor.nombre}</Dato>
            {marca?.eslogan && <Dato nombre="Lema">{marca.eslogan}</Dato>}
          </Datos>
          {marca && (
            <ul className="u-ajustes-colores" aria-label="Colores de tu marca">
              {COLORES.map(([clave, nombre]) => (
                <li key={clave} className="u-ajustes-color">
                  <span className="u-ajustes-color-muestra" style={{ background: marca.colores[clave] }} aria-hidden />
                  {nombre}
                </li>
              ))}
            </ul>
          )}
          <p className="u-suave u-chico">
            {marca ? "Va en las fichas en PDF, en las imágenes y videos para redes y en la entrada del panel." : "Todavía no tienes logo ni colores: las fichas y las imágenes salen sin marca."}
          </p>
        </Tarjeta>
      </Columna>
    </div>
  );
}
