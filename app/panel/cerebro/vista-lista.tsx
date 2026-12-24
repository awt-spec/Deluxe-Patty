import { frasePeriodo, INTENCIONES, type PeriodoCerebro } from "@/lib/panel/cerebro-cifras";
import type { datosActividad, Preguntaron } from "@/lib/panel/cerebro-datos";
import { paraBuscar } from "@/lib/panel/formato-panel";
import { Chip, FotoRedonda, Tarjeta, type Tono } from "../ui/piezas";
import { CeldaPrincipal, Tabla, type FilaTabla } from "../ui/tabla";
import { corta, Cuando, filaDeHecho, nombreDe, QUE_HIZO, TablaHechos } from "./hechos";

// Las listas que abren las cifras y las barras del Resumen, con todo lo que hubo en el periodo.

type Datos = Awaited<ReturnType<typeof datosActividad>>;

export function ListaHizo({ datos: d, asistente, periodo, ahora }: { datos: Datos; asistente: string; periodo: PeriodoCerebro; ahora: Date }) {
  // Lo de siempre se puede elegir aunque no haya; mandar sola o no llegar, solo si pasó.
  const hay = new Set(d.hechos.flatMap((h) => (h.noLlego ? ["no_llego", h.que] : [h.que])));
  const opciones = Object.entries(QUE_HIZO).filter(([k]) => (k !== "sola" && k !== "no_llego") || hay.has(k));
  return (
    <Tarjeta sinRelleno>
      <TablaHechos
        etiqueta={`Lo que hizo ${asistente} ${frasePeriodo(periodo)}`}
        buscar="Buscar cliente o mensaje"
        filtros={[{ clave: "que", todos: "Todo lo que hizo", opciones: opciones.map(([valor, nombre]) => ({ valor, nombre })) }]}
        ordenInicial={{ clave: "cuando", direccion: "desc" }}
        filas={d.hechos.map((h) => filaDeHecho(h, ahora, d.zona, asistente))}
        sinResultados={`Nada de eso ${frasePeriodo(periodo)}.`}
      />
    </Tarjeta>
  );
}

const TONO: Record<string, Tono> = { consulta_propiedad: "verde", agendar_visita: "morado", pasar_a_corredor: "azul", otro: "gris" };

function filaDePregunta(p: Preguntaron, ahora: Date, zona: string): FilaTabla {
  const quien = nombreDe(p.cliente);
  const href = `/panel/conversaciones/${p.conversacionId}`;
  const de = p.de === "pasar_a_corredor" ? "Te toca a ti" : INTENCIONES[p.de as keyof typeof INTENCIONES];
  return {
    id: p.id,
    href,
    celdas: {
      cliente: <CeldaPrincipal href={href} izquierda={<FotoRedonda nombre={p.cliente?.nombre ?? null} telefono={p.cliente?.telefono ?? ""} tamano="chico" />} titulo={quien} />,
      dijo: <span className="u-cerebro-dos">{corta(p.texto)}</span>,
      como: (
        <Chip tono={TONO[p.de]} punto>
          {de}
        </Chip>
      ),
      cuando: <Cuando iso={p.cuando} ahora={ahora} zona={zona} />,
    },
    orden: { cliente: quien, cuando: p.cuando },
    texto: paraBuscar(`${quien} ${p.cliente?.telefono ?? ""} ${p.texto.slice(0, 600)}`),
    filtros: { de: p.de },
  };
}

export function ListaPreguntaron({ datos: d, periodo, ahora }: { datos: Datos; periodo: PeriodoCerebro; ahora: Date }) {
  return (
    <Tarjeta sinRelleno className="u-cerebro-hechos">
      <Tabla
        etiqueta={`Lo que preguntaron los clientes ${frasePeriodo(periodo)}`}
        unidad={["mensaje", "mensajes"]}
        buscar="Buscar cliente o mensaje"
        filtros={[{ clave: "de", todos: "De todo", opciones: Object.entries(INTENCIONES).map(([valor, nombre]) => ({ valor, nombre })) }]}
        columnas={[
          { clave: "cliente", titulo: "Cliente", orden: "asc", ancho: "22%" },
          { clave: "dijo", titulo: "Lo que dijo" },
          { clave: "como", titulo: "De qué", ancho: "190px" },
          { clave: "cuando", titulo: "Cuándo", lado: "derecha", orden: "desc", ancho: "120px" },
        ]}
        ordenInicial={{ clave: "cuando", direccion: "desc" }}
        filas={d.preguntaron.map((p) => filaDePregunta(p, ahora, d.zona))}
        sinResultados={d.preguntaron.length ? `Nadie preguntó eso ${frasePeriodo(periodo)}.` : `Nadie te ha escrito ${frasePeriodo(periodo)}.`}
      />
    </Tarjeta>
  );
}
