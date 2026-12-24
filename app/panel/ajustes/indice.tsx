import { comisionTexto, horaEnQueLlega, horaPlanTexto } from "@/lib/panel/ajustes-reglas";
import { nombreVista, rutaAjustes, VISTAS_AJUSTES, type VistaAjustes } from "@/lib/panel/ajustes-secciones";
import { zonasTexto } from "@/lib/panel/ajustes-zonas";
import { miles } from "@/lib/panel/formato-panel";
import { IconoAgenda, IconoAlerta, IconoAsistente, IconoCandado, IconoFlecha, IconoLlave, IconoRayo, IconoResumen, IconoTablero } from "../iconos";
import { EnlaceRapido } from "../ui/enlace-rapido";
import type { Icono } from "../ui/piezas";
import type { PropsSeccion } from "./datos";

// El índice de Ajustes: cada sección con lo que tiene puesto. En la computadora va a la izquierda; en el teléfono es la pantalla.

interface Renglon {
  Icono: Icono;
  valor: React.ReactNode;
  /** Algo que revisar: va con dibujo y no solo con color. */
  revisar?: boolean;
  /** Lo que la guía de la asistente señala dentro de esa sección. Mientras no esté abierta, señala su renglón. */
  lugares: string[];
}

export async function Indice({ sesion: { corredor, usuario }, datos, abierta, enPantalla }: PropsSeccion & { /** La que se pidió en la dirección. */ abierta: VistaAjustes | null; /** La que se ve en la computadora. */ enPantalla: VistaAjustes }) {
  const d = await datos;
  const asistente = corredor.nombre_asistente ?? "Patty";
  const zonas = d.busqueda?.zonas;
  const { buscador } = d.conexiones;
  const revisarBuscador = buscador.tono === "ambar";
  const [buzon, servidor] = (usuario.email ?? "").split("@");
  const renglones: Record<VistaAjustes, Renglon> = {
    resumen: { Icono: IconoTablero, valor: d.porRevisar ? `${d.porRevisar} ${d.porRevisar === 1 ? "cosa" : "cosas"} por arreglar` : "Sin fallas", revisar: d.porRevisar > 0, lugares: ["google"] },
    asistente: { Icono: IconoAsistente, valor: d.conexiones.modo.estado, revisar: d.conexiones.modo.tono === "ambar", lugares: ["nombre", "respuesta-automatica", "ir-sola", "tono", "temas"] },
    negocio: { Icono: IconoResumen, valor: `Comisión del ${comisionTexto(Number(corredor.comision_pct ?? 5))} %`, lugares: ["comision"] },
    agenda: { Icono: IconoAgenda, valor: `Plan a las ${horaPlanTexto(horaEnQueLlega(corredor.hora_plan_dia))}`, lugares: ["hora-plan"] },
    duenos: {
      Icono: IconoLlave,
      valor: revisarBuscador ? buscador.estado : !zonas ? "No se pudo leer" : !zonas.length ? "Sin zonas" : zonas.length > 3 ? `${zonas.length} zonas` : zonasTexto(zonas),
      revisar: revisarBuscador,
      lugares: ["busqueda", "zonas"],
    },
    consumo: {
      Icono: IconoRayo,
      valor: d.mensajes === undefined ? "No se pudo leer" : `${miles(d.mensajes)} de ${miles(corredor.tope_mensajes_mes)} mensajes`,
      revisar: d.mensajes !== undefined && d.mensajes >= corredor.aviso_mensajes_mes,
      lugares: [],
    },
    cuenta: {
      Icono: IconoCandado,
      // Si el correo no cabe en un renglón, se parte en la arroba.
      valor: (
        <span>
          {buzon}
          <wbr />
          {servidor && `@${servidor}`}
        </span>
      ),
      lugares: [],
    },
  };
  return (
    <nav className="u-ajustes-indice" aria-label="Secciones de Ajustes">
      <ul className="u-ajustes-indice-lista">
        {VISTAS_AJUSTES.map((v) => {
          const r = renglones[v];
          return (
            <li key={v}>
              <EnlaceRapido href={rutaAjustes(v)} className="u-ajustes-renglon" data-puesta={v === enPantalla ? "si" : undefined} aria-current={v === abierta ? "page" : undefined} data-patty={`ajustes-ver-${v}`}>
                <span className="u-ajustes-renglon-icono" aria-hidden>
                  <r.Icono tamano={19} />
                </span>
                <span className="u-ajustes-renglon-texto">
                  <span className="u-ajustes-renglon-nombre">{nombreVista(v, asistente)}</span>
                  <span className="u-ajustes-renglon-valor" data-revisar={r.revisar ? "si" : undefined}>
                    {r.revisar && <IconoAlerta tamano={14} />}
                    {r.valor}
                  </span>
                  {/* En el teléfono, sin sección abierta, el resumen no está a la vista. */}
                  {v !== abierta && r.lugares.map((l) => <span key={l} className={v === enPantalla ? "u-ajustes-lugar u-solo-tel" : "u-ajustes-lugar"} data-patty={`ajustes-${l}`} />)}
                </span>
                <span className="u-solo-tel" aria-hidden>
                  <IconoFlecha tamano={18} />
                </span>
              </EnlaceRapido>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
