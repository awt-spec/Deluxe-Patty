import type { Metadata } from "next";
import { telefonoBonito } from "@/lib/crm/perfil";
import { todas } from "@/lib/datos/todas";
import { fechaCortaEn } from "@/lib/formato";
import { nombreConocido, seReconocePor, type Conocido } from "@/lib/panel/duenos-conocidos";
import { paraBuscar } from "@/lib/panel/formato-panel";
import { sesionConCorredor } from "@/lib/panel/sesion";
import { Aviso } from "../../aviso";
import { BotonEnviar } from "../../boton-enviar";
import { IconoPersonas } from "../../iconos";
import { CampoArea } from "../../ui/campos";
import { Formulario } from "../../ui/formulario";
import { Cabecera, Chip, Columna, FotoRedonda, Pagina, Rejilla, Tarjeta, Vacio } from "../../ui/piezas";
import { Tabla, type ColumnaTabla, type FilaTabla } from "../../ui/tabla";
import { TarjetaPlegable } from "../../ui/tarjeta-plegable";
import { agregarCorredores, deshacerConocido } from "./acciones";
import { QuitarConocido } from "./quitar";
import "./corredores.css";

export const metadata: Metadata = { title: "Corredores conocidos" };

// Corredores conocidos: sus anuncios no salen como dueños directos. La lista dice con qué reconoce la búsqueda a cada uno y a quién le
// falta un dato para reconocerlo. Se lee y se guarda con la sesión del corredor (RLS).

const COLUMNAS: ColumnaTabla[] = [
  { clave: "nombre", titulo: "Corredor", orden: "asc" },
  { clave: "reconoce", titulo: "Cómo se reconoce", orden: "asc", tel: "todo" },
  { clave: "agregado", titulo: "Agregado", orden: "desc", tel: "no" },
  { clave: "quitar", titulo: "Quitar", lado: "derecha", tel: "arriba" },
];

export default async function CorredoresConocidos({ searchParams }: { searchParams: Promise<{ aviso?: string }> }) {
  const { aviso } = await searchParams;
  const { supabase, corredor } = await sesionConCorredor();
  const lista = await todas<Conocido>("corredores_bloqueados", (desde, hasta) =>
    supabase
      .from("corredores_bloqueados")
      .select("id, nombre, telefono, empresa, anunciante_e24_id, created_at")
      .eq("corredor_id", corredor.id)
      .order("created_at", { ascending: false })
      .order("id")
      .range(desde, hasta),
  );
  const faltan = lista.filter((c) => !seReconocePor(c)).length;
  const asistente = corredor.nombre_asistente ?? "Patty";
  const formulario = (
    <Formulario accion={agregarCorredores} alDeshacer={deshacerConocido} limpiar className="u-campos" etiqueta="Agregar corredores conocidos">
      <CampoArea
        nombre="lista"
        etiqueta="Uno por línea, con su nombre, su teléfono o ambos"
        renglones={5}
        marcador={"María Solís, 8888-1234, RE/MAX\n7000-1111\nInmobiliaria del Oeste"}
      />
      <div className="u-campos-pie">
        <BotonEnviar texto="Agregar" pendiente="Agregando…" tipo="primario" />
      </div>
    </Formulario>
  );

  return (
    <Pagina className="u-duenos-conocidos">
      <Cabecera
        titulo="Corredores conocidos"
        migas={[{ texto: "Dueños directos", href: "/panel/duenos" }, { texto: "Corredores conocidos" }]}
        apoyo="Sus anuncios no salen en Dueños directos. Se agregan solos cuando marcas uno como «Es corredor»."
      />
      <Aviso texto={aviso} />
      <Rejilla columnas="lateral" className="u-duenos-conocidos-partes">
        {lista.length === 0 ? (
          <Tarjeta>
            <Vacio Icono={IconoPersonas} titulo="Todavía no hay corredores conocidos">
              Agrega los que conoces, o toca «Es corredor» en un anuncio de Dueños directos: así no vuelven a salir.
            </Vacio>
          </Tarjeta>
        ) : (
          <Tarjeta sinRelleno titulo="Tu lista" numero={lista.length} apoyo={faltan === 0 ? undefined : faltan === 1 ? "A 1 le falta un dato para reconocerlo" : `A ${faltan} les falta un dato para reconocerlos`}>
            <Tabla
              columnas={COLUMNAS}
              filas={lista.map((c) => fila(c, corredor.zona_horaria))}
              buscar={lista.length > 5 ? "Buscar por nombre, empresa o teléfono" : undefined}
              buscarPatty="corredores-buscar"
              filtros={lista.length > 5 && faltan > 0 ? [{ clave: "dato", todos: "Todos", opciones: [{ valor: "falta", nombre: "Les falta un dato" }] }] : undefined}
              ordenInicial={{ clave: "agregado", direccion: "desc" }}
              unidad={["corredor", "corredores"]}
              sinResultados="Nadie con ese nombre o teléfono."
              etiqueta="Corredores conocidos"
            />
          </Tarjeta>
        )}
        <Columna>
          {lista.length === 0 ? (
            <Tarjeta titulo="Agregar corredores">{formulario}</Tarjeta>
          ) : (
            <TarjetaPlegable titulo="Agregar corredores" resumen="Con su nombre, su teléfono o ambos" className="u-duenos-conocidos-agregar">
              {formulario}
            </TarjetaPlegable>
          )}
          <Tarjeta titulo={`Cómo los reconoce ${asistente}`}>
            <ul className="u-duenos-conocidos-como">
              <li className="u-duenos-conocidos-modo">
                <strong>Por su cuenta de Encuentra24.</strong> Se guarda sola al tocar «Es corredor» en un anuncio.
              </li>
              <li className="u-duenos-conocidos-modo">
                <strong>Por su teléfono.</strong> Si lo escribe en el anuncio.
              </li>
              <li className="u-duenos-conocidos-modo">
                <strong>Por su nombre.</strong> Con apellido, o el de su empresa. Un nombre solo no alcanza: taparía a los dueños que se llaman igual.
              </li>
            </ul>
          </Tarjeta>
        </Columna>
      </Rejilla>
    </Pagina>
  );
}

function fila(c: Conocido, zona: string): FilaTabla {
  const nombre = nombreConocido(c);
  const telefono = c.telefono ? telefonoBonito(c.telefono) : "";
  const por = seReconocePor(c);
  return {
    id: c.id,
    texto: paraBuscar([c.nombre, c.empresa, telefono].filter(Boolean).join(" ")),
    orden: { nombre, reconoce: por, agregado: c.created_at },
    filtros: { dato: por ? "" : "falta" },
    celdas: {
      nombre: (
        <span className="u-tabla-principal">
          <FotoRedonda nombre={c.nombre ?? c.empresa} telefono={c.telefono ?? c.id} />
          <span className="u-fila-texto">
            <span className="u-duenos-conocido-nombre">{nombre}</span>
            <span className="u-duenos-conocido-detalle u-duenos-conocido-datos">
              {c.empresa && <span>{c.empresa}</span>}
              {c.nombre && telefono && <span className="u-num">{telefono}</span>}
            </span>
          </span>
        </span>
      ),
      reconoce: por ?? <Chip tono="ambar">Falta el apellido o el teléfono</Chip>,
      agregado: (
        <span className="u-duenos-conocido-cuando">
          <span className="u-num">{fechaCortaEn(c.created_at, zona)}</span>
          <span className="u-duenos-conocido-detalle">{c.anunciante_e24_id ? "Desde un anuncio" : "A mano"}</span>
        </span>
      ),
      quitar: <QuitarConocido id={c.id} nombre={nombre} />,
    },
  };
}
