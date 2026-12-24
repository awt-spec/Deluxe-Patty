"use client";

import Link from "next/link";
import type { CasaDeProbar, ClienteDeProbar } from "@/lib/panel/cerebro-datos";
import { INTENCIONES } from "@/lib/panel/cerebro-cifras";
import { hora } from "@/lib/panel/formato-panel";
import { cuandoCorto } from "@/lib/panel/inicio-reglas";
import { telefonoBonito } from "@/lib/crm/perfil";
import { conCodigo } from "@/lib/simulador/casa";
import { EN_LA_AGENDA, resumenAnterior, type LineaRespuesta, type PruebaAnterior } from "@/lib/simulador/guardado";
import type { PreguntaDeVerdad } from "@/lib/simulador/preguntas";
import { IconoCerrar, IconoEnviar } from "../iconos";
import { Miniatura } from "../miniatura";
import { CampoElegir } from "../ui/elegir";
import { Enlace } from "../ui/piezas";
import type { Prueba } from "./usar-prueba";

export interface DatosProbarla {
  casas: CasaDeProbar[];
  clientes: ClienteDeProbar[];
  preguntas: PreguntaDeVerdad[];
}

export const nombreDe = (c: ClienteDeProbar) => c.nombre?.trim() || telefonoBonito(c.telefono);

interface Props {
  p: Prueba;
  datos: DatosProbarla;
  asistente: string;
  zona: string;
  /** Después de tocar algo que cambia la conversación: en el teléfono, cierra la hoja. */
  alUsar?: () => void;
}

/** Quién habla y por qué casa pregunta. */
export function QuienYCasa({ p, datos, asistente }: Props) {
  const cliente = datos.clientes.find((c) => c.id === p.prueba.quien);
  return (
    <fieldset className="u-probar-elegir" disabled={p.ocupado}>
      <legend className="u-oculto">Quién habla y por qué casa pregunta</legend>
      <CampoElegir
        nombre="quien"
        etiqueta="Quién le escribe"
        opcional
        marcador="Un cliente nuevo"
        sinResultados="No hay un chat con ese nombre."
        valor={p.prueba.quien ?? ""}
        opciones={datos.clientes.map((c) => ({ valor: c.id, nombre: nombreDe(c), detalle: c.nombre ? telefonoBonito(c.telefono) : undefined, buscar: c.telefono }))}
        alCambiar={(v) => p.elegirQuien(v || null)}
        ayuda={
          cliente && (
            <>
              {asistente} recuerda lo último que hablaron y sus visitas. <Enlace href={`/panel/conversaciones/${cliente.conversacionId}`}>Ver su chat</Enlace>
            </>
          )
        }
        dataPatty="probar-quien"
      />
      {datos.casas.length > 0 ? (
        <CampoElegir
          nombre="casa"
          etiqueta="Por qué casa pregunta"
          opcional
          marcador="Ninguna en especial"
          sinResultados="No hay una casa activa con ese nombre."
          valor={p.prueba.casa ?? ""}
          opciones={datos.casas.map((c) => ({ valor: c.id, nombre: c.titulo, detalle: [c.codigo, c.zona].filter(Boolean).join(" · "), foto: c.foto }))}
          alCambiar={(v) => p.elegirCasa(v || null)}
          dataPatty="probar-casa"
        />
      ) : (
        <p className="u-suave">
          Todavía no tienes casas activas, así que no tiene de qué hablar. <Enlace href="/panel/propiedades/nueva">Agregar una</Enlace>
        </p>
      )}
    </fieldset>
  );
}

/** Preguntas que sí le han hecho: se mandan de un toque, sin borrar lo que haya en la caja. */
export function PreguntasReales({ p, datos, alUsar }: Props) {
  const dicho = p.prueba.lineas.flatMap((l) => ("texto" in l ? [l.texto] : []));
  if (!datos.preguntas.length) return <p className="u-suave u-probar-sin">Cuando te escriban, aquí quedan sus preguntas para repetirlas.</p>;
  return (
    <ul className="u-lista">
      {datos.preguntas.map((q) => (
        <li key={q.texto}>
          <button
            type="button"
            className="u-fila u-probar-pregunta"
            disabled={p.ocupado || p.llena}
            onClick={() => {
              void p.mandar(conCodigo(q.texto, p.casa, dicho));
              alUsar?.();
            }}
          >
            <span className="u-fila-texto">
              <span className="u-probar-pregunta-texto">{q.texto}</span>
              <span className="u-fila-detalle">{q.de === "no_supo" ? "No la supo contestar" : INTENCIONES[q.de]}</span>
            </span>
            <IconoEnviar tamano={16} />
          </button>
        </li>
      ))}
    </ul>
  );
}

/** Las pruebas que se dejaron, guardadas en este navegador. */
export function Anteriores({ p, datos, zona, alUsar }: Props) {
  const ahora = new Date();
  const quien = (a: PruebaAnterior) => {
    const c = datos.clientes.find((x) => x.id === a.quien);
    return c ? nombreDe(c) : a.quien ? "Un cliente que ya no está" : "Un cliente nuevo";
  };
  const comienzo = (a: PruebaAnterior) => a.lineas.find((l) => l.tipo === "cliente")?.texto ?? "";
  return (
    <ul className="u-lista">
      {p.anteriores.map((a) => (
        <li key={a.en} className="u-probar-anterior">
          <button
            type="button"
            className="u-fila"
            disabled={p.ocupado}
            onClick={() => {
              p.abrir(a);
              alUsar?.();
            }}
          >
            <span className="u-fila-texto">
              <span className="u-fila-titulo">{quien(a)}</span>
              <span className="u-fila-detalle">
                {cuandoCorto(new Date(a.en).toISOString(), ahora, zona, (d) => hora(d, zona))} · {resumenAnterior(a)}
              </span>
              <span className="u-fila-detalle">«{comienzo(a)}»</span>
            </span>
          </button>
          <button type="button" className="u-boton-icono" aria-label={`Borrar la prueba que empieza con «${comienzo(a).slice(0, 60)}»`} disabled={p.ocupado} onClick={() => p.borrar(a)}>
            <IconoCerrar tamano={16} />
          </button>
        </li>
      ))}
    </ul>
  );
}

/** Algo que usó: todo el renglón lleva a su lugar. */
function Usado({ href, titulo, detalle, foto }: { href: string; titulo: string; detalle: string; foto?: string | null }) {
  return (
    <dd>
      <Link href={href} className="u-probar-usado">
        {foto && <Miniatura src={foto} ancho={120} />}
        <span>
          <span className="u-probar-usado-titulo">{titulo}</span>
          <span className="u-probar-corto">{detalle}</span>
        </span>
      </Link>
    </dd>
  );
}

/** De dónde salió una respuesta: las casas, lo enseñado y la agenda que usó. */
export function EnQueSeBaso({ linea: l, asistente, casas }: { linea: LineaRespuesta; asistente: string; casas: CasaDeProbar[] }) {
  const u = l.uso;
  if (!u) return null;
  const nada = !u.casas.length && !u.sabe.length && !u.agenda && !u.teLoPaso;
  return (
    <div className="u-probar-baso">
      <p className="u-probar-cita">
        <span className="u-probar-corto">{l.texto}</span>
      </p>
      <dl className="u-probar-baso-datos">
        {l.entendio && (
          <>
            <dt>Entendió</dt>
            <dd>{INTENCIONES[l.entendio]}</dd>
          </>
        )}
        {u.casas.length > 0 && (
          <>
            <dt>{u.casas.length === 1 ? "La casa" : "Las casas"}</dt>
            {u.casas.map((c) => (
              <Usado
                key={c.id}
                href={`/panel/propiedades/${c.id}`}
                titulo={c.titulo}
                detalle={`${[c.codigo, c.zona].filter(Boolean).join(" · ")}${c.nombrada ? "" : ". No la nombra, pero venían hablando de ella."}`}
                foto={casas.find((x) => x.id === c.id)?.foto}
              />
            ))}
          </>
        )}
        {u.sabe.length > 0 && (
          <>
            <dt>Lo que le enseñaste</dt>
            {u.sabe.map((k) => (
              <Usado key={k.tema} href="/panel/cerebro?ver=sabe" titulo={k.tema} detalle={k.respuesta} />
            ))}
          </>
        )}
        {u.agenda && (
          <>
            <dt>Tu agenda</dt>
            <Usado href="/panel/agenda/horario" titulo={l.agenda ? EN_LA_AGENDA[l.agenda] : "Miró tus horas libres"} detalle="Ver mi horario de visitas" />
          </>
        )}
        {u.teLoPaso && (
          <>
            <dt>Te lo pasó</dt>
            <Usado href="/panel/cerebro?ver=contesta#reglas" titulo="Es de los temas que te tocan a ti" detalle="Ver los temas" />
          </>
        )}
      </dl>
      {nada ? (
        <p>
          No nombra tus casas ni repite nada de lo que le enseñaste. Si debía saberlo, <Enlace href="/panel/cerebro?ver=sabe#ensenar">enséñaselo</Enlace>.
        </p>
      ) : (
        <p className="u-suave">Sale de comparar lo que contestó {asistente} con tus datos.</p>
      )}
    </div>
  );
}
