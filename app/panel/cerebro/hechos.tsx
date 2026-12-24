import { etiquetaCorta } from "@/lib/agenda/formato";
import { telefonoBonito } from "@/lib/crm/perfil";
import { acortar } from "@/lib/formato";
import { duracion, listasDe, type Hecho, type PersonaChat } from "@/lib/panel/cerebro-cifras";
import { nombreCorto } from "@/lib/panel/cerebro-mapa";
import { hora, paraBuscar } from "@/lib/panel/formato-panel";
import { cuandoCorto } from "@/lib/panel/inicio-reglas";
import { Chip, Enlace, FotoRedonda, type Tono } from "../ui/piezas";
import { CeldaPrincipal, Tabla, type ColumnaTabla, type FilaTabla, type PropsTabla } from "../ui/tabla";

// Lo que hizo la asistente, en filas de tabla: con quién, qué le dijeron, qué hizo y cómo salió. Lo usan el Resumen (lo último) y la
// lista completa. En el teléfono la fila se lee como un correo: quién y cómo salió, lo que dijo y cuándo, y lo que ella contestó.

export const nombreDe = (c: PersonaChat | null) => (c ? (c.nombre ?? telefonoBonito(c.telefono)) : "Cliente");

const COMO: Record<Hecho["que"], { texto: string; tono: Tono }> = {
  sola: { texto: "La mandó sola", tono: "azul" },
  igual: { texto: "Sin cambios", tono: "verde" },
  corregida: { texto: "La corregiste", tono: "morado" },
  no_mandada: { texto: "No la mandaste", tono: "gris" },
  espera: { texto: "Respuesta lista", tono: "ambar" },
  paso: { texto: "Te lo pasó", tono: "azul" },
  visita: { texto: "Agendó visita", tono: "verde" },
};

/** Los nombres de cada filtro de la lista: los mismos que abren las cifras y las barras del Resumen. */
export const QUE_HIZO = {
  contesto: "Lo que contestó",
  igual: "Sin cambios",
  corregida: "Las corregiste",
  no_mandada: "No las mandaste",
  sola: "Las mandó sola",
  espera: "Esperan tu visto bueno",
  paso: "Te lo pasó a ti",
  visita: "Visitas que agendó",
  no_llego: "No le llegó al cliente",
} as const;

const COLUMNAS: ColumnaTabla[] = [
  { clave: "cliente", titulo: "Cliente", orden: "asc", ancho: "var(--ancho-cliente, 18%)" },
  { clave: "dijo", titulo: "Le dijeron", ancho: "var(--ancho-dijo, 26%)" },
  { clave: "hizo", titulo: "Qué hizo" },
  { clave: "como", titulo: "Cómo salió", ancho: "150px" },
  { clave: "tardo", titulo: "Tardó", lado: "derecha", orden: "desc", ancho: "94px" },
  { clave: "cuando", titulo: "Cuándo", lado: "derecha", orden: "desc", ancho: "var(--ancho-cuando, 112px)" },
];

/** La tabla con sus columnas ya puestas. `ordenable`: false en la corta del Resumen, que siempre va de lo más nuevo a lo más viejo. */
export function TablaHechos({ ordenable = true, ...props }: Omit<PropsTabla, "columnas" | "unidad"> & { ordenable?: boolean }) {
  return (
    <div className="u-cerebro-hechos">
      <Tabla unidad={["cosa", "cosas"]} columnas={ordenable ? COLUMNAS : COLUMNAS.map((c) => ({ ...c, orden: undefined }))} {...props} />
    </div>
  );
}

/** «Hoy», «Ayer», «Lunes» o «11 nov», y debajo la hora. */
export function Cuando({ iso, ahora, zona }: { iso: string; ahora: Date; zona: string }) {
  return (
    <span className="u-cerebro-cuando">
      {cuandoCorto(iso, ahora, zona, () => "Hoy")} <small>{hora(iso, zona)}</small>
    </span>
  );
}

const nada = <span className="u-cerebro-nada">—</span>;
/** En la lista se ven dos renglones: el resto se lee en el chat. */
export const corta = (t: string) => acortar(t, 280);

export function filaDeHecho(h: Hecho, ahora: Date, zona: string, asistente: string): FilaTabla {
  const quien = nombreDe(h.cliente);
  const como = h.noLlego ? { texto: "No le llegó", tono: "rojo" as const } : COMO[h.que];
  const visita = h.cita && etiquetaCorta(new Date(h.cita.inicio), zona);
  const hizo = h.que === "paso" ? "Te lo dejó a ti" : corta(h.texto);
  const dijo = h.dijo && corta(h.dijo);
  return {
    id: h.id,
    href: `/panel/conversaciones/${h.conversacionId}`,
    celdas: {
      cliente: (
        <CeldaPrincipal
          href={`/panel/conversaciones/${h.conversacionId}`}
          izquierda={<FotoRedonda nombre={h.cliente?.nombre ?? null} telefono={h.cliente?.telefono ?? ""} tamano="chico" />}
          titulo={quien}
        />
      ),
      dijo: dijo ? <span className="u-cerebro-dos">{dijo}</span> : nada,
      hizo: h.cita ? (
        <span className="u-cerebro-visita">
          <Enlace href={`/panel/agenda/visita/${h.cita.id}`}>{visita}</Enlace>
          {h.cita.casa && <span className="u-corto">{h.cita.casa}</span>}
        </span>
      ) : (
        <span className={h.que === "paso" ? "u-cerebro-dos u-cerebro-ya-dicho" : "u-cerebro-dos"}>
          {h.que !== "paso" && <span className="u-solo-tel u-cerebro-voz">{`${nombreCorto(asistente, 14)}${h.tardo === null ? "" : `, en ${duracion(h.tardo)}`}: `}</span>}
          {hizo}
        </span>
      ),
      como: (
        <>
          <Chip tono={como.tono} punto>
            {como.texto}
          </Chip>
          {h.tardo !== null && <span className="u-cerebro-tardo">Tardó {duracion(h.tardo)}</span>}
        </>
      ),
      tardo: h.tardo === null ? nada : duracion(h.tardo),
      cuando: <Cuando iso={h.cuando} ahora={ahora} zona={zona} />,
    },
    orden: { cliente: quien, tardo: h.tardo, cuando: h.cuando },
    texto: paraBuscar(`${quien} ${h.cliente?.telefono ?? ""} ${dijo ?? ""} ${visita ? `visita ${visita} ${h.cita?.casa ?? ""}` : hizo}`),
    filtros: { que: listasDe(h) },
  };
}
