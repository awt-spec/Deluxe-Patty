import type { Franja } from "@/lib/agenda/disponibilidad";
import { etiquetaCorta, rangoBloqueo } from "@/lib/agenda/formato";
import { zonaDeCasa } from "@/lib/agenda/ruta";
import { sinPartirHora } from "@/lib/crm/lista-clientes";
import type { Corredor } from "@/lib/datos/tipos";
import type { Apartado, MiDia } from "@/lib/panel/agenda-datos";
import { cuantoLibre, enlaceAgenda, mayuscula, nombreDe, ratosLibres, sinRatosLibres } from "@/lib/panel/agenda-vista";
import { porAnotar } from "@/lib/panel/como-te-fue";
import { BotonEnviar } from "../../boton-enviar";
import { IconoCandado, IconoFlecha } from "../../iconos";
import { EnlaceRapido } from "../../ui/enlace-rapido";
import { Formulario } from "../../ui/formulario";
import { CajaIcono, Enlace, Lista, Tarjeta } from "../../ui/piezas";
import { TarjetaPlegable } from "../../ui/tarjeta-plegable";
import { quitarBloqueoAgenda, restaurarBloqueo } from "../acciones";
import { ComoTeFue } from "../como-te-fue";
import { asistenteDe } from "./piezas";

// Lo que acompaña a la ruta del día: lo que falta anotar de otros días, los ratos en que cabe otra visita y lo apartado de la semana.

/** Cuántas se ven de una vez: las demás están en Todas. */
const A_LA_VISTA = 4;

export function PorAnotar({ visitas, zona }: { visitas: MiDia["porAnotar"]; zona: string }) {
  if (!visitas.length) return null;
  return (
    <Tarjeta
      className="u-agenda-por-anotar"
      titulo="Por anotar"
      apoyo="De otros días. ¿Cómo te fue?"
      accion={visitas.length > A_LA_VISTA ? <Enlace href={enlaceAgenda({ vista: "lista", ver: "sin_anotar" })}>Ver todas</Enlace> : undefined}
      sinRelleno
    >
      <Lista>
        {visitas.slice(0, A_LA_VISTA).map((v) => {
          const nombre = nombreDe(v.cliente);
          return (
            <li key={v.id} className="u-lista-item">
              <ComoTeFue visita={porAnotar({ ...v, cliente: { id: v.cliente.id, nombre } }, zona)} className="u-fila">
                <span className="u-fila-texto">
                  <span className="u-fila-titulo">{nombre}</span>
                  <span className="u-fila-detalle">
                    {sinPartirHora(etiquetaCorta(new Date(v.inicio), zona))}
                    {v.casa && ` · ${zonaDeCasa(v.casa) ?? v.casa.titulo}`}
                  </span>
                </span>
                <span className="u-fila-derecha u-agenda-anotar">
                  Anotar <IconoFlecha tamano={15} />
                </span>
              </ComoTeFue>
            </li>
          );
        })}
      </Lista>
    </Tarjeta>
  );
}

export function RatosLibres({ corredor, ruta, horarios, hoy, conGoogle }: { corredor: Corredor; ruta: MiDia["ruta"]; horarios: Franja[]; hoy: string; conGoogle: boolean }) {
  const ratos = ratosLibres(ruta, corredor.zona_base ?? null, corredor.zona_horaria);
  return (
    <Tarjeta className="u-agenda-libres" titulo="Ratos libres" apoyo={cuantoLibre(ruta.huecos) ?? undefined} sinRelleno>
      {ratos.length ? (
        <Lista>
          {ratos.map((r) => (
            <li key={r.href} className="u-lista-item">
              <EnlaceRapido href={r.href} className="u-fila">
                <span className="u-fila-texto">
                  <span className="u-fila-titulo">{sinPartirHora(r.texto)}</span>
                  <span className="u-fila-detalle">{[r.dura, r.ojo].filter(Boolean).join(" · ")}</span>
                </span>
                <span className="u-fila-derecha u-agenda-anotar">
                  Agendar <IconoFlecha tamano={15} />
                </span>
              </EnlaceRapido>
            </li>
          ))}
        </Lista>
      ) : (
        <p className="u-agenda-nada">{sinRatosLibres({ fecha: ruta.fecha, hoy, horarios, asistente: asistenteDe(corredor) })}</p>
      )}
      {conGoogle && ratos.length > 0 && <p className="u-agenda-nada">Lo que solo está en tu Google Calendar no sale aquí: revísalo antes de agendar.</p>}
    </Tarjeta>
  );
}

export function TiempoApartado({ apartado, zona, fecha }: { apartado: Apartado[]; zona: string; fecha: string }) {
  const cuantos = apartado.length;
  return (
    <TarjetaPlegable
      className="u-agenda-apartado"
      dataPatty="agenda-bloqueos"
      titulo="Tiempo apartado"
      apoyo="Esta semana. Ahí no se agendan visitas."
      resumen={cuantos ? `${cuantos === 1 ? "Un rato" : `${cuantos} ratos`} esta semana` : "Nada esta semana"}
      accion={<Enlace href={`/panel/agenda/bloquear?fecha=${fecha}`}>Apartar</Enlace>}
      sinRelleno
    >
      {cuantos ? (
        <Lista>
          {apartado.map((b) => {
            const cuando = rangoBloqueo(b, zona);
            return (
              <li key={b.id} className="u-lista-item">
                <Formulario accion={quitarBloqueoAgenda} alDeshacer={restaurarBloqueo} className="u-fila">
                  <input type="hidden" name="id" value={b.id} />
                  <CajaIcono Icono={IconoCandado} />
                  <span className="u-fila-texto">
                    <span className="u-agenda-motivo">{b.motivo ?? "Sin visitas"}</span>
                    <span className="u-suave u-chico">{mayuscula(cuando)}</span>
                  </span>
                  <BotonEnviar tipo="normal" chico texto="Quitar" pendiente="Quitando…" ariaLabel={`Quitar lo apartado: ${cuando}`} />
                </Formulario>
              </li>
            );
          })}
        </Lista>
      ) : (
        <p className="u-agenda-nada">No tienes tiempo apartado esta semana.</p>
      )}
    </TarjetaPlegable>
  );
}
