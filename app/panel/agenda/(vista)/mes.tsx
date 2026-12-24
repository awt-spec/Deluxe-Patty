import { faltaConfirmar } from "@/lib/agenda/estado-visita";
import { cuadriculaMes, fechaDeIso } from "@/lib/agenda/tiempo";
import { leerAgenda, resumenMes, type VisitaAgenda } from "@/lib/panel/agenda-datos";
import { DIAS_CORTOS, diaDe, enlaceAgenda, estadoDeVisita, nombreDeMes, sinMitad, tituloDeDia, trozoDelDia } from "@/lib/panel/agenda-vista";
import { hora } from "@/lib/panel/formato-panel";
import { mayuscula, primerNombre } from "@/lib/panel/visita-reglas";
import { IconoAgregar, IconoCandado } from "../../iconos";
import { EnlaceRapido } from "../../ui/enlace-rapido";
import { BotonEnlace, Cifra, Cifras, Enlace, Lista, Rejilla, Tarjeta } from "../../ui/piezas";
import { Leyenda, RenglonVisita, type PropsVista } from "./piezas";

// El mes: un punto por visita, del color de su estado, y la lista del día que se toca. Las cifras son solo del mes elegido.

const DIAS = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];
/** Cuántas caben en la casilla de un día, en la computadora. */
const EN_LA_CASILLA = 2;

const cuantasVisitas = (n: number) => (n === 0 ? "sin visitas" : n === 1 ? "1 visita" : `${n} visitas`);

export async function VistaMes({ supabase, corredor, pedido, ahora, hoy }: PropsVista) {
  const zona = corredor.zona_horaria;
  const mes = pedido.fecha.slice(0, 7);
  const semanas = cuadriculaMes(mes);
  const { visitas, apartado } = await leerAgenda(supabase, corredor, semanas[0]![0]!, semanas.at(-1)![6]!);
  const r = resumenMes(visitas, mes, ahora, zona);
  const conDia = visitas.map((v) => ({ v, dia: diaDe(v.inicio, zona) }));
  const de = (fecha: string) => conDia.filter((x) => x.dia === fecha).map((x) => x.v);
  const delDia = de(pedido.fecha);
  const anotadas = r.hechas + r.noLlegaron;
  const lista = (ver: "pasadas" | "canceladas" | "sin_anotar" | "sin_confirmar", estado?: "realizada" | "no_asistio") => enlaceAgenda({ vista: "lista", ver, mes, estado });
  return (
    <>
      <Rejilla columnas="lateral" className="u-agenda-mes">
        <section className="u-tarjeta u-agenda-calendario" aria-label={`Visitas de ${nombreDeMes(mes)}`}>
          <div className="u-agenda-mes-dias" aria-hidden>
            {[1, 2, 3, 4, 5, 6, 0].map((d) => (
              <span key={d}>{DIAS_CORTOS[d]}</span>
            ))}
          </div>
          <ul className="u-agenda-mes-casillas">
            {semanas.flat().map((fecha) => {
              const suyas = de(fecha);
              const cuentan = suyas.filter((v) => v.estado !== "cancelada").length;
              const tonos = [...new Set(suyas.map((v) => estadoDeVisita(v, ahora).tono))];
              // Una más de las que caben ocupa lo mismo que decir «y 1 más».
              const aLaVista = suyas.length > EN_LA_CASILLA + 1 ? EN_LA_CASILLA : suyas.length;
              const cerrado = apartado.filter((b) => trozoDelDia(b, fecha, zona));
              const f = fechaDeIso(fecha)!;
              return (
                <li key={fecha} className="u-agenda-mes-casilla">
                  <EnlaceRapido
                    href={enlaceAgenda({ vista: "mes", fecha })}
                    scroll={false}
                    className="u-agenda-mes-dia"
                    data-otro={fecha.startsWith(mes) ? undefined : "si"}
                    data-hoy={fecha === hoy ? "si" : undefined}
                    aria-current={fecha === pedido.fecha ? "date" : undefined}
                  >
                    <span className="u-oculto">
                      {DIAS[f.diaSemana]} {f.dia}
                      {fecha === hoy && ", hoy"}: {cuantasVisitas(cuentan)}
                      {detalleDeEstados(suyas, ahora)}
                      {cerrado.length > 0 && ", con tiempo apartado"}
                    </span>
                    <span className="u-agenda-mes-numero" aria-hidden>
                      {f.dia}
                    </span>
                    {cerrado.length > 0 && (
                      <span className="u-agenda-mes-cerrado" aria-hidden>
                        <IconoCandado tamano={13} />
                      </span>
                    )}
                    <span className="u-agenda-mes-visitas u-solo-pc" aria-hidden>
                      {suyas.slice(0, aLaVista).map((v) => (
                        <span key={v.id} className="u-agenda-mes-visita" data-tono={estadoDeVisita(v, ahora).tono} data-cancelada={v.estado === "cancelada" ? "si" : undefined}>
                          <span className="u-corto">
                            {sinMitad(hora(v.inicio, zona))}
                            <span className="u-agenda-mes-de"> {mayuscula(primerNombre(v.cliente))}</span>
                          </span>
                        </span>
                      ))}
                      {suyas.length > aLaVista && <span className="u-agenda-mes-mas">y {suyas.length - aLaVista} más</span>}
                    </span>
                    <span className="u-agenda-mes-puntos u-solo-tel" aria-hidden>
                      {tonos.map((t) => (
                        <span key={t} className="u-agenda-punto" data-tono={t} />
                      ))}
                    </span>
                  </EnlaceRapido>
                </li>
              );
            })}
          </ul>
          <Leyenda />
        </section>
        <Tarjeta
          className="u-agenda-mes-lista"
          titulo={tituloDeDia(pedido.fecha, hoy, zona, false)}
          accion={<Enlace href={enlaceAgenda({ vista: "dia", fecha: pedido.fecha })}>Ver mi día</Enlace>}
          pie={
            pedido.fecha >= hoy ? (
              <BotonEnlace href={`/panel/agenda/nueva?fecha=${pedido.fecha}`} chico Icono={IconoAgregar}>
                {pedido.fecha === hoy ? "Agendar hoy" : "Agendar ese día"}
              </BotonEnlace>
            ) : undefined
          }
          sinRelleno
        >
          {delDia.length ? (
            <Lista>
              {delDia.map((v) => (
                <RenglonVisita key={v.id} v={v} ahora={ahora} zona={zona} />
              ))}
            </Lista>
          ) : (
            <p className="u-agenda-nada">{pedido.fecha < hoy ? "Ese día no tuviste visitas." : "Ese día no tienes visitas."}</p>
          )}
        </Tarjeta>
      </Rejilla>
      <Cifras etiqueta={`Las visitas de ${nombreDeMes(mes)}`}>
        <Cifra etiqueta="Se hicieron" valor={r.hechas} nota={r.visitas ? `de ${cuantasVisitas(r.visitas)} del mes` : "Sin visitas este mes"} href={lista("pasadas", "realizada")} />
        <Cifra etiqueta="No llegaron" valor={r.noLlegaron} nota={r.pctNoLlegaron === null ? undefined : `${r.pctNoLlegaron} % de ${anotadas === 1 ? "1 anotada" : `${anotadas} anotadas`}`} href={lista("pasadas", "no_asistio")} />
        <Cifra etiqueta="Se cancelaron" valor={r.canceladas} nota="No cuentan en el total" href={lista("canceladas")} />
        <Cifra etiqueta="Sin anotar" valor={r.sinAnotar} tono={r.sinAnotar ? "ambar" : undefined} nota={r.sinAnotar ? "Di cómo salieron" : "Todo anotado"} href={lista("sin_anotar")} />
        <Cifra etiqueta="Sin confirmar" valor={r.porConfirmar} tono={r.porConfirmar ? "ambar" : undefined} nota={r.porConfirmar ? "Por venir" : "Nada pendiente"} href={lista("sin_confirmar")} />
      </Cifras>
    </>
  );
}

/** ", 1 sin confirmar, 2 canceladas": lo que dicen los puntos de color. */
function detalleDeEstados(visitas: VisitaAgenda[], ahora: Date): string {
  const cuenta = new Map<string, number>();
  for (const v of visitas) {
    const que = faltaConfirmar(v, ahora) ? "sin confirmar" : estadoDeVisita(v, ahora).texto.toLowerCase();
    cuenta.set(que, (cuenta.get(que) ?? 0) + 1);
  }
  return [...cuenta].map(([que, n]) => `, ${n} ${que}`).join("");
}
