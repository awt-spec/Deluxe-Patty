"use client";

import { useId, useState } from "react";
import { MAX_TEXTO_CALIFICACION, MOTIVOS, NADA, cosasEnsenadas, escribioSuVersion, fraseEnsenadas, fraseGuardado, motivoDeDato, resumenPrueba, type Motivo } from "@/lib/simulador/calificar";
import { temaParaEnsenar, type CasaDePrueba } from "@/lib/simulador/casa";
import { acumularPlan, enlacesCerebro, type CalificacionEnPrueba, type Calificaciones, type LineaRespuesta } from "@/lib/simulador/guardado";
import { LIMITES } from "@/lib/panel/texto-libre";
import { sinConexion } from "../conservar-borrador";
import { IconoEstrella, IconoPulgarAbajo, IconoPulgarArriba } from "../iconos";
import { CampoFichas } from "../ui/campos";
import { Hoja } from "../ui/hoja";
import { BotonEnlace, Enlace, Nota } from "../ui/piezas";
import { calificarRespuesta } from "./calificar";

const TEMAS = "/panel/cerebro?ver=contesta#reglas";

/** Los pulgares de una respuesta. Marcarla basta; con «No me gustó» se abre además la hoja para enseñarle. */
export function Pulgares({ calificacion, alCambiar, alEnsenar }: { calificacion: CalificacionEnPrueba | undefined; alCambiar: (c: CalificacionEnPrueba) => void; alEnsenar: () => void }) {
  const valor = calificacion?.valor;
  return (
    <span className="u-probar-pulgares" role="group" aria-label="Calificar esta respuesta">
      <button
        type="button"
        className="u-probar-pulgar"
        data-valor="bien"
        aria-label="Bien contestado"
        aria-pressed={valor === "bien"}
        title="Bien contestado"
        data-patty="probar-bien"
        // Lo que ya le enseñó con esta respuesta sigue contando.
        onClick={() => valor !== "bien" && alCambiar({ valor: "bien", ensenadas: calificacion?.ensenadas, plan: calificacion?.plan })}
      >
        <IconoPulgarArriba tamano={18} />
      </button>
      <button
        type="button"
        className="u-probar-pulgar"
        data-valor="mal"
        aria-label="No me gustó"
        aria-pressed={valor === "mal"}
        aria-haspopup="dialog"
        title="No me gustó"
        data-patty="probar-mal"
        onClick={() => {
          if (valor !== "mal") alCambiar({ ...calificacion, valor: "mal" });
          alEnsenar();
        }}
      >
        <IconoPulgarAbajo tamano={18} />
      </button>
    </span>
  );
}

/** Lo que pasó al calificarla mal: qué aprendió, y probarlo otra vez o ir a cambiar los temas. */
export function QueAprendio({ calificacion: c, ocupado, alRepetir }: { calificacion: CalificacionEnPrueba | undefined; ocupado: boolean; alRepetir: () => void }) {
  if (c?.valor !== "mal" || !c.frase) return null;
  return (
    <div className="u-probar-aprendio" role="status">
      <p>{c.frase}</p>
      {c.plan?.irAAjustes ? (
        <BotonEnlace href={TEMAS} chico dataPatty="probar-ir-ajustes">
          Cambiar los temas
        </BotonEnlace>
      ) : (
        (c.ensenadas ?? 0) > 0 && (
          <button type="button" className="u-boton" data-tamano="chico" disabled={ocupado} data-patty="probar-otra-vez" onClick={alRepetir}>
            Probar otra vez esta pregunta
          </button>
        )
      )}
    </div>
  );
}

/** «No me gustó»: qué estuvo mal y cómo lo dirías tú. De ahí aprende. */
export function HojaNoMeGusto({
  linea,
  casa,
  asistente,
  calificacion,
  alCerrar,
  alListo,
}: {
  /** La respuesta que se está corrigiendo; null con la hoja cerrada. */
  linea: LineaRespuesta | null;
  casa: CasaDePrueba | null;
  asistente: string;
  calificacion: CalificacionEnPrueba | undefined;
  alCerrar: () => void;
  alListo: (c: CalificacionEnPrueba) => void;
}) {
  return (
    <Hoja abierta={linea !== null} alCerrar={alCerrar} titulo="¿Qué estuvo mal?">
      {linea && (
        <NoMeGusto
          key={linea.id}
          linea={linea}
          casa={casa}
          asistente={asistente}
          motivoInicial={calificacion?.motivo}
          alListo={(c) => {
            // Lo ya guardado no se deshace al cambiar de motivo: se suma.
            alListo({ ...c, ensenadas: (calificacion?.ensenadas ?? 0) + (c.ensenadas ?? 0), plan: c.plan ? acumularPlan(calificacion?.plan, c.plan) : calificacion?.plan });
            alCerrar();
          }}
        />
      )}
    </Hoja>
  );
}

function NoMeGusto({ linea, casa, asistente, motivoInicial, alListo }: { linea: LineaRespuesta; casa: CasaDePrueba | null; asistente: string; motivoInicial: Motivo | undefined; alListo: (c: CalificacionEnPrueba) => void }) {
  const id = useId();
  const [motivo, setMotivo] = useState<Motivo | null>(motivoInicial ?? null);
  const [texto, setTexto] = useState(linea.texto.slice(0, MAX_TEXTO_CALIFICACION));
  const [tema, setTema] = useState(temaParaEnsenar(linea.pregunta, casa).slice(0, LIMITES.tema));
  const [enLoQueSabe, setEnLoQueSabe] = useState(true);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** Ya le había enseñado otra respuesta para ese tema: se decide antes de guardar. */
  const [yaSabe, setYaSabe] = useState<{ tema: string; respuesta: string } | null>(null);
  const escribio = escribioSuVersion(linea.texto, texto);
  const dato = motivoDeDato(motivo);
  const conTema = dato && (escribio ? enLoQueSabe : true);

  async function ensenar({ cambiar = false, guardarlo = true } = {}) {
    if (guardando) return;
    if (!motivo) return setError("Elige qué estuvo mal.");
    if (conTema && guardarlo && !tema.trim()) return setError("Escribe de qué se trata, para que lo encuentre cuando pregunten.");
    if (sinConexion()) return setError("No hay conexión. Lo que escribiste sigue aquí: vuelve a intentarlo.");
    setGuardando(true);
    setError(null);
    setYaSabe(null);
    try {
      const r = await calificarRespuesta({ motivo, pregunta: tema, original: linea.texto, texto, guardarEnLoQueSabe: dato && escribio && enLoQueSabe && guardarlo, cambiar });
      if (!r.ok) return "yaSabe" in r ? setYaSabe(r.yaSabe) : setError(r.error);
      alListo({ valor: "mal", motivo, ensenadas: cosasEnsenadas(r.plan), plan: r.plan, frase: fraseGuardado(r.plan, asistente) });
    } catch {
      setError("No se pudo conectar. Lo que escribiste sigue aquí: vuelve a intentarlo.");
    } finally {
      setGuardando(false);
    }
  }

  return (
    <div className="u-probar-mejorar">
      <div className="u-campo">
        <p className="u-campo-nombre">Le preguntaron</p>
        <p className="u-probar-cita">{linea.pregunta}</p>
      </div>
      <CampoFichas nombre="motivo" etiqueta="Qué pasó" opciones={MOTIVOS.map((m) => ({ valor: m.id, nombre: m.texto }))} valor={motivoInicial} alCambiar={(m) => setMotivo(m as Motivo)} dataPatty="probar-motivos" />

      {motivo === "pasarmelo" ? (
        <>
          <p className="u-suave">Los temas que {asistente} te pasa a ti se eligen en «Cómo contesta». Desde aquí no se cambian.</p>
          <div className="u-cabecera-acciones">
            <BotonEnlace href={TEMAS} tipo="primario" dataPatty="probar-ir-ajustes">
              Cambiar los temas
            </BotonEnlace>
            <button
              type="button"
              className="u-boton"
              onClick={() => {
                const plan = { ...NADA, irAAjustes: true };
                alListo({ valor: "mal", motivo, ensenadas: 0, plan, frase: fraseGuardado(plan, asistente) });
              }}
            >
              Dejarla anotada
            </button>
          </div>
        </>
      ) : (
        <>
          <div className="u-campo">
            <label htmlFor={`${id}-texto`} className="u-campo-nombre">
              ¿Cómo lo habrías dicho tú?
              <span className="u-campo-opcional"> (si quieres)</span>
            </label>
            <textarea id={`${id}-texto`} className="u-entrada u-probar-version" value={texto} maxLength={MAX_TEXTO_CALIFICACION} data-patty="probar-como-lo-dirias" onChange={(e) => setTexto(e.target.value)} />
            <p className="u-campo-ayuda">Es lo que contestó {asistente}: cámbialo aquí mismo.</p>
          </div>
          {dato && escribio && (
            <label className="u-casilla">
              <input type="checkbox" className="u-casilla-marca" checked={enLoQueSabe} onChange={(e) => setEnLoQueSabe(e.target.checked)} />
              <span className="u-casilla-texto">
                <span className="u-casilla-nombre">Guardarlo también en lo que sabe</span>
                <span className="u-suave">Para cuando otro cliente pregunte lo mismo.</span>
              </span>
            </label>
          )}
          {conTema && (
            <div className="u-campo">
              <label htmlFor={`${id}-tema`} className="u-campo-nombre">
                De qué se trata
              </label>
              <input id={`${id}-tema`} className="u-entrada" value={tema} maxLength={LIMITES.tema} autoComplete="off" onChange={(e) => setTema(e.target.value)} />
            </div>
          )}
          {dato && !escribio && <p className="u-suave">Si no cambias la respuesta, queda como pregunta para ti en el Resumen y la contestas luego.</p>}
          {yaSabe && (
            <Nota tono="ambar" rol="alert">
              Ya le habías enseñado «{yaSabe.tema}»: «{yaSabe.respuesta}» ¿La cambias por esta?
              <span className="u-cabecera-acciones">
                <button type="button" className="u-boton" data-tipo="primario" onClick={() => void ensenar({ cambiar: true })}>
                  Cambiarla
                </button>
                <button type="button" className="u-boton" onClick={() => void ensenar({ guardarlo: false })}>
                  Dejar la que tenía
                </button>
              </span>
            </Nota>
          )}
          {error && (
            <p className="u-campo-error" role="alert">
              {error}
            </p>
          )}
          {!yaSabe && (
            <div className="u-cabecera-acciones">
              <button type="button" className="u-boton" data-tipo="primario" aria-disabled={guardando} data-patty="probar-ensenar" onClick={() => void ensenar()}>
                {guardando ? "Guardando…" : "Enseñárselo"}
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}

/** Cómo va la prueba: cuántas bien, lo que le enseñó y la nota de 1 a 5. */
export function ResumenDePrueba({ calificaciones, nota, alPonerNota }: { calificaciones: Calificaciones; nota: number | null; alPonerNota: (n: number | null) => void }) {
  const r = resumenPrueba(calificaciones);
  const enlaces = enlacesCerebro(Object.values(calificaciones).flatMap((c) => (c?.plan ? [c.plan] : [])));
  return (
    <section className="u-probar-resumen" aria-label="Cómo va la prueba" data-patty="probar-resumen">
      <p className="u-probar-cuenta">
        {r.total ? (
          <>
            <strong>{r.bien} bien</strong>, {r.mal} por mejorar
          </>
        ) : (
          "Toca el pulgar bajo cada respuesta para calificarla."
        )}
      </p>
      {r.ensenadas > 0 && (
        <p className="u-probar-ensenado">
          {fraseEnsenadas(r.ensenadas)}
          {enlaces.map((e) => (
            <Enlace key={e.href} href={e.href} dataPatty="probar-ver-cerebro">
              {e.texto}
            </Enlace>
          ))}
        </p>
      )}
      <Estrellas nota={nota} alPonerNota={alPonerNota} />
    </section>
  );
}

function Estrellas({ nota, alPonerNota }: { nota: number | null; alPonerNota: (n: number | null) => void }) {
  return (
    <span className="u-probar-estrellas" role="group" aria-label="Nota de esta prueba, de 1 a 5" data-patty="probar-estrellas">
      {[1, 2, 3, 4, 5].map((n) => (
        <button key={n} type="button" className="u-probar-estrella" data-llena={nota !== null && n <= nota ? "si" : undefined} aria-pressed={nota === n} aria-label={`${n} de 5`} onClick={() => alPonerNota(nota === n ? null : n)}>
          <IconoEstrella tamano={20} />
        </button>
      ))}
    </span>
  );
}
