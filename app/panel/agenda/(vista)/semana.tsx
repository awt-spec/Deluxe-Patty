import type { CSSProperties } from "react";
import { activa, faltaAnotar } from "@/lib/agenda/estado-visita";
import { horaConArticulo, rangoBloqueo } from "@/lib/agenda/formato";
import { rutaDelDia, zonaDeCasa, type RutaDelDia } from "@/lib/agenda/ruta";
import { fechaDeIso, minutosDe, minutosLocales, semanaDe } from "@/lib/agenda/tiempo";
import { leerAgenda, type Agenda, type VisitaAgenda } from "@/lib/panel/agenda-datos";
import {
  cuantoLibre,
  diaCorto,
  diaDe,
  encabezadoDelDia,
  enlaceAgenda,
  enlaceNueva,
  estadoDeVisita,
  horasALaVista,
  marcaDeHora,
  mayuscula,
  nombreDe,
  ponerEnElDia,
  sinMitad,
  tituloDeDia,
  trozoDelDia,
  type Trozo,
} from "@/lib/panel/agenda-vista";
import { hora } from "@/lib/panel/formato-panel";
import { IconoAgregar, IconoAlerta } from "../../iconos";
import { EnlaceRapido } from "../../ui/enlace-rapido";
import { Lista } from "../../ui/piezas";
import { RayaDeAhora } from "./acciones-visita";
import { IconoCarro } from "./iconos";
import { asistenteDe, Leyenda, RenglonVisita, SinHorario, type PropsVista } from "./piezas";

// La semana. Donde caben siete columnas, una cuadrícula con las horas; donde no (el teléfono), una lista por día. Los dos dicen lo mismo
// y la hoja de estilos muestra el que cabe.

interface DiaDeSemana {
  fecha: string;
  ruta: RutaDelDia<VisitaAgenda>;
  trozos: Trozo<VisitaAgenda>[];
  aparte: VisitaAgenda[];
  /** Cuándo recibe visitas y qué tiene apartado, en minutos de ese día. */
  recibe: { desde: number; hasta: number }[];
  apartado: { id: string; desde: number; hasta: number; motivo: string | null; cuando: string }[];
}

export async function VistaSemana({ supabase, corredor, pedido, ahora, hoy }: PropsVista) {
  const zona = corredor.zona_horaria;
  const fechas = semanaDe(pedido.fecha);
  const agenda = await leerAgenda(supabase, corredor, fechas[0]!, fechas[6]!);
  const dias = fechas.map((fecha) => armarDia(fecha, agenda, corredor, ahora));
  return (
    <>
      {!agenda.horarios.length && <SinHorario asistente={asistenteDe(corredor)} />}
      <section className="u-tarjeta u-agenda-semana" aria-label="Las visitas de la semana">
        <Cuadricula dias={dias} horarios={agenda.horarios} hoy={hoy} ahora={ahora} zona={zona} />
        <div className="u-agenda-por-dia">
          {dias.map((d) => (
            <PorDia key={d.fecha} d={d} hoy={hoy} ahora={ahora} zona={zona} />
          ))}
        </div>
      </section>
      <div className="u-solo-pc">
        <Leyenda />
      </div>
    </>
  );
}

function armarDia(fecha: string, agenda: Agenda, corredor: PropsVista["corredor"], ahora: Date): DiaDeSemana {
  const zona = corredor.zona_horaria;
  const ruta = rutaDelDia({ fecha, corredor, ahora, ...agenda });
  const libres = ruta.huecos.flatMap((h) => trozoDelDia({ inicio: h.desde.toISOString(), fin: h.hasta.toISOString() }, fecha, zona) ?? []);
  const apartado = agenda.apartado.flatMap((b) => {
    const t = trozoDelDia(b, fecha, zona);
    return t ? [{ id: b.id, ...t, motivo: b.motivo, cuando: rangoBloqueo(b, zona) }] : [];
  });
  return {
    fecha,
    ruta,
    apartado,
    ...ponerEnElDia(agenda.visitas, fecha, zona, [...libres, ...apartado]),
    recibe: agenda.horarios.filter((h) => h.dia_semana === fechaDeIso(fecha)!.diaSemana).map((h) => ({ desde: minutosDe(h.hora_inicio), hasta: minutosDe(h.hora_fin) })),
  };
}

const minutos = (a: number, b?: number) => ({ "--a": a, "--b": b }) as CSSProperties;

function Cuadricula({ dias, horarios, hoy, ahora, zona }: { dias: DiaDeSemana[]; horarios: Agenda["horarios"]; hoy: string; ahora: Date; zona: string }) {
  const vista = horasALaVista(
    horarios,
    dias.flatMap((d) => d.trozos),
  );
  const marcas = Array.from({ length: (vista.hasta - vista.desde) / 60 }, (_, i) => vista.desde + i * 60);
  const recortar = <T extends { desde: number; hasta: number }>(t: T) => ({ ...t, desde: Math.max(t.desde, vista.desde), hasta: Math.min(t.hasta, vista.hasta) });
  const aLaVista = (t: { desde: number; hasta: number }) => t.desde < vista.hasta && t.hasta > vista.desde;
  /** Tiene al lado la tira de una cancelada. */
  const junto = (d: DiaDeSemana, x: { desde: number; hasta: number }) => (d.trozos.some((t) => t.tira && t.desde < x.hasta && t.hasta > x.desde) ? "si" : undefined);
  return (
    <div className="u-agenda-cuadricula" style={{ "--desde": vista.desde, "--hasta": vista.hasta } as CSSProperties}>
      <span className="u-agenda-esquina" />
      {dias.map(({ fecha, ruta }) => {
        const { cuenta, carro, noDa } = encabezadoDelDia(ruta, zona);
        return (
          <EnlaceRapido
            key={fecha}
            href={enlaceAgenda({ vista: "dia", fecha })}
            scroll={false}
            className="u-agenda-encabezado"
            data-hoy={fecha === hoy ? "si" : undefined}
            data-paso={fecha < hoy ? "si" : undefined}
          >
            <span className="u-agenda-encabezado-dia">
              {mayuscula(diaCorto(fecha))}
              {fecha === hoy && <span className="u-oculto"> (hoy)</span>}
            </span>
            <span className="u-agenda-encabezado-visitas">{cuenta}</span>
            {carro && (
              <span className="u-agenda-encabezado-carro">
                <IconoCarro tamano={14} /> {carro}
                <span className="u-oculto"> de carro</span>
              </span>
            )}
            {noDa && (
              <span className="u-agenda-encabezado-mal">
                <IconoAlerta tamano={14} /> No da tiempo
              </span>
            )}
          </EnlaceRapido>
        );
      })}
      {dias.some((d) => d.aparte.length > 0) && (
        <>
          <span className="u-agenda-aparte-nombre">Fuera de hora</span>
          {dias.map((d) => (
            <div key={d.fecha} className="u-agenda-aparte">
              {d.aparte.map((v) => (
                <Bloque key={v.id} v={v} ahora={ahora} zona={zona} alto="medio" deAnoche={diaDe(v.inicio, zona) < d.fecha} />
              ))}
            </div>
          ))}
        </>
      )}
      <div className="u-agenda-horas" aria-hidden>
        {marcas.map((m) => (
          <span key={m} className="u-agenda-marca" style={minutos(m)}>
            {marcaDeHora(m)}
          </span>
        ))}
      </div>
      {dias.map((d) => (
        <div key={d.fecha} className="u-agenda-columna" data-paso={d.fecha < hoy ? "si" : undefined}>
          {d.recibe.filter(aLaVista).map((r) => (
            <span key={r.desde} className="u-agenda-recibe" style={minutos(r.desde, r.hasta)} />
          ))}
          {marcas.map((m) => (
            <span key={m} className="u-agenda-linea" style={minutos(m)} />
          ))}
          {d.apartado
            .filter(aLaVista)
            .map(recortar)
            .map((b) => (
              <EnlaceRapido key={b.id} href={`/panel/agenda/bloquear?fecha=${d.fecha < hoy ? hoy : d.fecha}`} className="u-agenda-cerrado" data-junto={junto(d, b)} style={minutos(b.desde, b.hasta)} aria-label={`Tiempo apartado, ${b.cuando}${b.motivo ? `: ${b.motivo}` : ""}`}>
                {b.motivo ?? "Apartado"}
              </EnlaceRapido>
            ))}
          {d.ruta.huecos.flatMap((h) =>
            h.horas.map(({ inicio }, i) => {
              const desde = minutosLocales(inicio, zona);
              const hasta = h.horas[i + 1] ? minutosLocales(h.horas[i + 1]!.inicio, zona) : desde + (h.hasta.getTime() - inicio.getTime()) / 60_000;
              return (
                <EnlaceRapido
                  key={desde}
                  href={enlaceNueva(inicio, zona)}
                  className="u-agenda-libre"
                  data-junto={junto(d, { desde, hasta })}
                  style={minutos(desde, hasta)}
                  aria-label={`Agendar el ${tituloDeDia(d.fecha, hoy, zona).replace(/^(Hoy|Mañana), /, "").toLowerCase()} a ${horaConArticulo(inicio, zona)}`}
                >
                  <IconoAgregar tamano={16} />
                </EnlaceRapido>
              );
            }),
          )}
          {/* En orden de hora: cada visita con el camino para llegar, en el espacio que queda antes de ella. */}
          {d.trozos.map((t, i) => {
            const previo = Math.max(vista.desde, ...d.trozos.slice(0, i).flatMap((x) => (x.tira ? [] : [x.hasta])), ...d.apartado.filter((b) => b.desde < t.desde).map((b) => b.hasta));
            const { traslado } = d.ruta.paradas.find((p) => p.visita.id === t.visita.id) ?? { traslado: null };
            return (
              <div
                key={t.visita.id}
                className="u-agenda-puesta"
                data-tira={t.tira ? "si" : undefined}
                data-junto={t.tiras && !t.tira ? "si" : undefined}
                style={{ ...minutos(t.desde, t.hasta), "--carril": t.carril, "--carriles": t.carriles, "--tiras": t.tiras } as CSSProperties}
              >
                {traslado && t.carriles === 1 && t.desde - previo >= 17 && (
                  <span className="u-agenda-trayecto" data-mal={traslado.tarde > 0 ? "si" : undefined} title={`${traslado.minutos} min desde ${traslado.desde}`}>
                    <IconoCarro tamano={13} /> {traslado.minutos} min
                    <span className="u-oculto"> de carro desde {traslado.desde}</span>
                  </span>
                )}
                <Bloque v={t.visita} ahora={ahora} zona={zona} alto={t.tira ? "tira" : altoDe(t.hasta - t.desde)} tarde={traslado?.tarde} />
              </div>
            );
          })}
          {d.fecha === hoy && <RayaDeAhora zona={zona} desde={vista.desde} hasta={vista.hasta} />}
        </div>
      ))}
    </div>
  );
}

/** Qué cabe en el bloque según lo que dura: un renglón, dos o todo. En una tira angosta, solo su estado, a lo alto. */
type Alto = "chico" | "medio" | "entero" | "tira";
const altoDe = (min: number): Alto => (min < 30 ? "chico" : min < 60 ? "medio" : "entero");

/** Una visita en la semana: el color es su estado; la zona va escrita. Lo que no cabe a la vista lo dice al lector de pantalla. */
function Bloque({ v, ahora, zona, alto, tarde = 0, deAnoche = false }: { v: VisitaAgenda; ahora: Date; zona: string; alto: Alto; tarde?: number; /** Empezó el día anterior. */ deAnoche?: boolean }) {
  const { tono, texto } = estadoDeVisita(v, ahora);
  const nombre = nombreDe(v.cliente);
  const donde = v.casa ? (zonaDeCasa(v.casa) ?? "Falta la zona") : "Sin casa anotada";
  const cuando = deAnoche ? `Hasta ${horaConArticulo(new Date(v.fin), zona)}` : hora(v.inicio, zona);
  const aLaVista = alto === "chico" ? sinMitad(cuando) : cuando;
  const enTira = alto === "tira";
  return (
    <EnlaceRapido
      href={`/panel/agenda/visita/${v.id}`}
      className="u-agenda-bloque"
      data-tono={tono}
      data-alto={alto}
      data-paso={!activa(v.estado) || faltaAnotar(v, ahora) ? "si" : undefined}
      title={`${hora(v.inicio, zona)} · ${nombre} · ${donde} · ${texto}`}
    >
      <span className={enTira ? "u-oculto" : "u-agenda-bloque-hora"}>
        {aLaVista}
        {aLaVista !== cuando && <span className="u-oculto">{cuando.slice(aLaVista.length)}</span>}
      </span>
      <span className={enTira ? "u-oculto" : "u-agenda-bloque-nombre"}>{nombre}</span>
      <span className={alto === "entero" ? "u-agenda-bloque-dato" : "u-oculto"}>{donde}</span>
      <span className={alto === "entero" || enTira ? "u-agenda-bloque-estado" : "u-oculto"} data-mal={tarde > 0 ? "si" : undefined}>
        {tarde > 0 ? `${tarde} min tarde` : texto}
      </span>
    </EnlaceRapido>
  );
}

function PorDia({ d, hoy, ahora, zona }: { d: DiaDeSemana; hoy: string; ahora: Date; zona: string }) {
  const { visitas, cuenta, noDa } = encabezadoDelDia(d.ruta, zona);
  const suyas = [...d.trozos.map((t) => t.visita), ...d.aparte].filter((v) => diaDe(v.inicio, zona) === d.fecha).sort((a, b) => Date.parse(a.inicio) - Date.parse(b.inicio));
  const zonas = [...new Set(suyas.filter((v) => v.estado !== "cancelada").flatMap((v) => (v.casa ? (zonaDeCasa(v.casa) ?? []) : [])))];
  const libre = cuantoLibre(d.ruta.huecos);
  const dia = tituloDeDia(d.fecha, hoy, zona, false);
  return (
    <section className="u-agenda-del-dia" data-paso={d.fecha < hoy ? "si" : undefined} aria-label={dia}>
      <div className="u-agenda-del-dia-cabeza">
        <EnlaceRapido href={enlaceAgenda({ vista: "dia", fecha: d.fecha })} className="u-agenda-del-dia-nombre">
          <strong>{dia}</strong>
          <span className="u-suave">{[cuenta, visitas > 0 && zonas.join(", ")].filter(Boolean).join(" · ")}</span>
        </EnlaceRapido>
        {libre && (
          <EnlaceRapido href={enlaceNueva(d.ruta.huecos[0]!.horas[0]!.inicio, zona)} className="u-enlace">
            {libre}
            <span className="u-oculto">: agendar el {dia.replace(/^(Hoy|Mañana), /, "").toLowerCase()}</span>
          </EnlaceRapido>
        )}
      </div>
      {noDa && (
        <p className="u-agenda-del-dia-mal">
          <IconoAlerta tamano={16} /> No da tiempo de llegar a una visita
        </p>
      )}
      {/* La que empezó anoche ya salió en su día, con su hora: aquí, hasta cuándo sigue. */}
      {d.ruta.paradas
        .filter((p) => p.vieneDeAyer)
        .map(({ visita: v }) => (
          <p key={v.id} className="u-agenda-del-dia-apartado">
            Hasta {horaConArticulo(new Date(v.fin), zona)} sigue la visita con {nombreDe(v.cliente)}, de la noche anterior.
          </p>
        ))}
      {suyas.length > 0 && (
        <Lista>
          {suyas.map((v) => (
            <RenglonVisita key={v.id} v={v} ahora={ahora} zona={zona} />
          ))}
        </Lista>
      )}
      {d.apartado.map((b) => (
        <p key={b.id} className="u-agenda-del-dia-apartado">
          Apartado {b.desde === 0 && b.hasta === 24 * 60 ? "todo el día" : `de ${marcaExacta(b.desde)} a ${marcaExacta(b.hasta)}`}
          {b.motivo && `: ${b.motivo}`}
        </p>
      ))}
    </section>
  );
}

/** 780 → "1 p. m.", 810 → "1:30 p. m." */
const marcaExacta = (min: number) => (min % 60 ? marcaDeHora(min - (min % 60)).replace(" ", `:${String(min % 60).padStart(2, "0")} `) : marcaDeHora(min));
