import type { datosSaber } from "@/lib/panel/cerebro-datos";
import { CORRECCIONES_EN_USO, MAX_AL_CONTESTAR, conZonaPorConfirmar, ideasConEstado, type CosaSabida } from "@/lib/panel/cerebro-saber";
import { cuandoCorto } from "@/lib/panel/inicio-reglas";
import { IconoAgenda, IconoCasa, IconoChats, IconoCheck, IconoIdea, IconoLapiz } from "../iconos";
import { BotonEnlace, CajaIcono, Columna, Enlace, Fila, Lista, Plegable, Rejilla, Tarjeta, Vacio } from "../ui/piezas";
import { EnsenarleAlgo } from "./ensenarle";
import { diasDelHorario, resumenHorario } from "./resumen";
import { Olvidadas, TablaSaber } from "./tabla-saber";

// Enseñarle: lo que sabe (se busca, se cambia, se olvida) y, al lado, enseñarle algo nuevo, lo que falta de las casas y de dónde aprende.

type Datos = Awaited<ReturnType<typeof datosSaber>>;
const CASAS_A_LA_VISTA = 5;
const POCAS = 5;
const cosas = (n: number, una: string, varias: string) => `${n} ${n === 1 ? una : varias}`;

export function VistaSabe({ datos: d, asistente, zona, ahora }: { datos: Datos; asistente: string; zona: string; ahora: Date }) {
  const dia = (iso: string) => cuandoCorto(iso, ahora, zona, () => "Hoy");
  const vista = ({ id, tema, respuesta, grupo, origen, cambiado, enUso, casaId }: CosaSabida) => ({ id, tema, respuesta, grupo, origen, cambiado, dia: dia(cambiado), enUso, casaId });
  const ideas = ideasConEstado(d.sabe.map((s) => s.tema));
  const porCompletar = conZonaPorConfirmar(d.huecos, d.preguntas);
  const fuentes = [
    { Icono: IconoCasa, titulo: "Tus casas", detalle: d.casas.length ? `${cosas(d.casas.length, "casa", "casas")} en oferta` : "Todavía no hay ninguna en oferta", href: "/panel/propiedades" },
    { Icono: IconoAgenda, titulo: "Tu horario de visitas", detalle: diasDelHorario(resumenHorario(d.franjas)), href: "/panel/agenda/horario" },
    { Icono: IconoLapiz, titulo: "Tus correcciones", detalle: d.correcciones ? `${cosas(d.correcciones, "corrección", "correcciones")}; usa ${d.correcciones <= CORRECCIONES_EN_USO ? "todas" : `las ${CORRECCIONES_EN_USO} más nuevas`}` : "Cuando cambias una respuesta, aprende de ti", href: "/panel/cerebro?ver=contesta#correcciones" },
    { Icono: IconoChats, titulo: "Tu tono y los temas que te pasa", detalle: "Cómo escribe y qué no contesta", href: "/panel/cerebro?ver=contesta" },
  ];
  // Con pocas cosas la tabla es corta: lo que falta de las casas va debajo de ella, y no todo en la columna angosta.
  const pocas = d.sabe.length <= POCAS;
  const porCasa = (
    <Tarjeta titulo="Lo que falta de tus casas" numero={porCompletar.length || null} tonoNumero="ambar" apoyo={porCompletar.length ? "Sin eso te tiene que preguntar" : undefined} id="huecos" sinRelleno pie={porCompletar.length > CASAS_A_LA_VISTA ? <Enlace href="/panel/propiedades">Ver las {porCompletar.length} en Mis casas</Enlace> : undefined}>
      {porCompletar.length ? (
        <Lista etiqueta="Casas por completar">
          {porCompletar.slice(0, CASAS_A_LA_VISTA).map((c) => (
            <Fila key={c.id} href={`/panel/propiedades/${c.id}`} titulo={c.titulo} detalle={c.falta.join(" · ")} />
          ))}
        </Lista>
      ) : (
        <Vacio Icono={IconoCheck} titulo={d.casas.length ? "Tus casas están completas" : "Todavía no hay casas en oferta"} accion={d.casas.length ? undefined : <BotonEnlace href="/panel/propiedades/nueva">Agregar una casa</BotonEnlace>} />
      )}
    </Tarjeta>
  );
  return (
    <Rejilla columnas="lateral">
      <Columna>
        <Plegable titulo="Enséñale algo" resumen="Lo usa desde ya" id="ensenar-tel" className="u-solo-tel">
          <EnsenarleAlgo ideas={ideas} asistente={asistente} lugar="tel" />
        </Plegable>
        <Tarjeta
          titulo="Lo que sabe"
          numero={d.sabe.length || null}
          apoyo={d.sabe.length > MAX_AL_CONTESTAR ? `Al contestar tiene a mano las ${MAX_AL_CONTESTAR} que cambiaste de último` : undefined}
          sinRelleno
          dataPatty="cerebro-pestana-sabe"
        >
          {d.sabe.length ? (
            <TablaSaber cosas={d.sabe.map(vista)} />
          ) : (
            <Vacio Icono={IconoIdea} titulo={`${asistente} todavía no sabe nada tuyo`}>
              Enséñale lo que más te preguntan: mascotas, formas de pago, requisitos para alquilar.
            </Vacio>
          )}
        </Tarjeta>
        {d.olvidadas.length > 0 && (
          <Plegable titulo="Olvidadas" numero={d.olvidadas.length} resumen="Ya no las usa" sinRelleno>
            <Olvidadas cosas={d.olvidadas.map(({ id, tema, respuesta, cambiado }) => ({ id, tema, respuesta, dia: dia(cambiado) }))} />
          </Plegable>
        )}
        {pocas && porCasa}
      </Columna>

      <Columna>
        <Tarjeta titulo="Enséñale algo" apoyo="Lo usa desde ya con tus clientes" id="ensenar" className="u-solo-pc" pie={d.preguntas.length > 0 ? <Pendientes cuantas={d.preguntas.length} /> : undefined}>
          <EnsenarleAlgo ideas={ideas} asistente={asistente} lugar="pc" />
        </Tarjeta>
        {!pocas && porCasa}
        <Tarjeta titulo="De dónde aprende" id="fuentes" sinRelleno accion={<Enlace href="/panel/cerebro?ver=mapa" dataPatty="cerebro-ver-mapa">Ver el mapa</Enlace>} dataPatty="cerebro-pestana-fuentes">
          <Lista etiqueta={`De dónde aprende ${asistente}`}>
            {fuentes.map((f) => (
              <Fila key={f.href} href={f.href} izquierda={<CajaIcono Icono={f.Icono} />} titulo={f.titulo} detalle={f.detalle} />
            ))}
          </Lista>
        </Tarjeta>
      </Columna>
    </Rejilla>
  );
}

const Pendientes = ({ cuantas }: { cuantas: number }) => (
  <span className="u-cerebro-esperan">
    {cuantas === 1 ? "1 pregunta espera" : `${cuantas} preguntas esperan`} tu respuesta
    <BotonEnlace href="/panel/cerebro?ver=necesita" tipo="suave" chico>
      Contestar
    </BotonEnlace>
  </span>
);
