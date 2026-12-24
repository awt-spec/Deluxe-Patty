import type { Renglon, VisitaAgenda, VisitaAnterior } from "@/lib/panel/agenda-datos";
import { activa, NOMBRE_ESTADO } from "@/lib/agenda/estado-visita";
import { diaConAnio, diaLargo } from "@/lib/agenda/formato";
import { fechaLocal } from "@/lib/agenda/tiempo";
import { textoDeHistoria, type TipoActividad } from "@/lib/crm/actividades";
import { contraElPrecio } from "@/lib/crm/casas-reglas";
import { montoExacto } from "@/lib/crm/dinero";
import { sinPartirHora } from "@/lib/crm/lista-clientes";
import { buscaVacia, resumenBusca, telefonoBonito } from "@/lib/crm/perfil";
import { estadoDeVisita, mayuscula } from "@/lib/panel/agenda-vista";
import { hora } from "@/lib/panel/formato-panel";
import { cuandoCorto } from "@/lib/panel/inicio-reglas";
import type { Preparacion } from "@/lib/panel/preparar-visita";
import type { FichaDeVisita } from "@/lib/panel/visita-datos";
import { avisoDeCasa, comoSeLlama, contraSuPresupuesto, primerNombre, type QuienLaVe } from "@/lib/panel/visita-reglas";
import { datosDeLaCasa, precioEnTexto, precioPorMetro } from "@/lib/propiedades/datos-casa";
import { anotarActividad, deshacerCambio } from "../../../clientes/acciones";
import { EnlaceWhatsApp } from "../../../conversaciones/enlace-whatsapp";
import { IconoAgenda, IconoCasa, IconoChats, IconoCheck, IconoCorreo, IconoEnviar, IconoEstrella, IconoFlecha, IconoLapiz, IconoMas, IconoTelefono } from "../../../iconos";
import { Miniatura } from "../../../miniatura";
import { BotonEnlace, Chip, ChipEtapa, Dato, Datos, Enlace, Fila, FotoRedonda, LineaTiempo, Lista, Nota, Tarjeta, Vacio, type Icono } from "../../../ui/piezas";
import { Preguntar } from "../../../ui/preguntar";
import { TarjetaPlegable } from "../../../ui/tarjeta-plegable";
import { CambiarCasa, FichaPdf } from "../piezas";

// Las tarjetas de la hoja de una visita. Solo forma: lo que dicen sale de lib/panel/agenda-datos.ts y visita-reglas.ts.

type Con = { v: VisitaAgenda; ficha: FichaDeVisita; zona: string; ahora: Date };

/** Para elegirle otra casa y para saber si esta ya es suya. */
export const quienLaVe = (v: VisitaAgenda, ficha: FichaDeVisita): QuienLaVe => ({ busca: v.cliente.busca, etapa: v.cliente.etapa, interes: ficha.interes, cerro: ficha.cerro });

/** "12 de diciembre"; con el año si no es el de hoy. */
const dia = (iso: string, ahora: Date, zona: string) => {
  const d = new Date(iso);
  const largo = fechaLocal(d, zona).anio === fechaLocal(ahora, zona).anio ? diaLargo(d, zona) : diaConAnio(d, zona);
  return mayuscula(largo);
};
const hace = (iso: string, ahora: Date, zona: string) => sinPartirHora(cuandoCorto(iso, ahora, zona, (d) => hora(d, zona)));

/** Llamar y escribirle: por su chat si lo tiene o, si no, desde el WhatsApp de quien vende (y queda anotado). */
export function Contactar({ v }: { v: VisitaAgenda }) {
  const { id, telefono } = v.cliente;
  const quien = primerNombre(v.cliente);
  return (
    <>
      <BotonEnlace href={`tel:${telefono}`} Icono={IconoTelefono} etiqueta={`Llamar a ${quien}`}>
        Llamar
      </BotonEnlace>
      {v.chat ? (
        <BotonEnlace href={`/panel/conversaciones/${v.chat}`} Icono={IconoChats} etiqueta={`WhatsApp de ${quien}`}>
          WhatsApp
        </BotonEnlace>
      ) : (
        <EnlaceWhatsApp telefono={telefono} texto="" accion={anotarActividad} datos={{ cliente: id, tipo: "mensaje" }} alDeshacer={deshacerCambio} className="u-boton">
          <IconoChats tamano={18} />
          WhatsApp
        </EnlaceWhatsApp>
      )}
    </>
  );
}

// --- Con quién ------------------------------------------------------------------------------------

export function ConQuien({ v, ficha, pregunta, children }: Con & { /** Para Patty. */ pregunta: string; /** Lo último que escribió, cuando llegue. */ children: React.ReactNode }) {
  const c = v.cliente;
  const quien = primerNombre(c);
  const suFicha = `/panel/clientes/${c.id}`;
  const alcanza = contraSuPresupuesto(c.busca, v.casa);
  const { presupuesto_max: presupuesto, ...loDemas } = c.busca;
  const oferta = c.oferta_monto;
  // Su oferta es por la casa que le interesa, que puede no ser la que va a ver hoy.
  const porEsta = !!v.casa && ficha.interes === v.casa.id;
  const contra = oferta && porEsta && v.casa!.moneda === c.oferta_moneda ? contraElPrecio(oferta, Number(v.casa!.precio) || null) : null;
  return (
    <Tarjeta titulo="Con quién" className="u-visita-quien" accion={<Enlace href={suFicha}>Ver su ficha</Enlace>} pie={<Preguntar pregunta={pregunta} />}>
      <div className="u-visita-persona">
        <FotoRedonda nombre={c.nombre} telefono={c.telefono} tamano="grande" />
        <div className="u-visita-persona-texto">
          <p className="u-visita-persona-nombre">
            <Enlace href={suFicha}>{comoSeLlama(c)}</Enlace>
            <ChipEtapa etapa={c.etapa} />
          </p>
          {c.nombre?.trim() && <p className="u-suave">{telefonoBonito(c.telefono)}</p>}
        </div>
        <div className="u-visita-persona-botones u-solo-pc">
          <Contactar v={v} />
        </div>
      </div>

      <Datos>
        <Dato nombre="Busca">
          {buscaVacia(loDemas) ? (
            <span className="u-visita-falta">
              No lo ha dicho. <Enlace href={`${suFicha}#busca`}>Anotarlo</Enlace>
            </span>
          ) : (
            // «3 cuartos» no se parte en dos renglones.
            mayuscula(resumenBusca(loDemas)).replace(/(\d) (?=\p{L})/gu, "$1\u00a0")
          )}
        </Dato>
        <Dato nombre="Puede pagar">
          {presupuesto ? (
            <>
              Hasta {montoExacto(presupuesto, c.busca.moneda ?? "USD")}
              {alcanza && <small className={alcanza.alcanza ? "u-visita-bien" : "u-visita-ojo"}>{alcanza.texto}</small>}
            </>
          ) : (
            <span className="u-visita-falta">
              No lo ha dicho. <Enlace href={`${suFicha}#busca`}>Anotarlo</Enlace>
            </span>
          )}
        </Dato>
        {oferta ? (
          <Dato nombre="Su oferta">
            {montoExacto(oferta, c.oferta_moneda)}
            <small>{[porEsta ? "Por esta casa" : ficha.interes ? "Por otra casa" : null, contra].filter(Boolean).join(", ")}</small>
          </Dato>
        ) : null}
      </Datos>

      {children}

      {c.notas?.trim() && (
        <div className="u-visita-notas">
          <h3 className="u-dato-nombre">Tus notas de {quien}</h3>
          <p>{c.notas.trim()}</p>
        </div>
      )}
    </Tarjeta>
  );
}

/** Lo último que escribió. Se pide aparte: la hoja no espera por esto. */
export async function LoUltimo({ v, preparacion, zona, ahora }: { v: VisitaAgenda; preparacion: Promise<Preparacion | null>; zona: string; ahora: Date }) {
  const p = await preparacion;
  if (!p) return <p className="u-suave">No pude traer su último mensaje. Vuelve a abrir esta pantalla.</p>;
  if (!p.ultimo || !v.chat) return null;
  return (
    <div className="u-visita-ultimo">
      <p className="u-dato-nombre">Lo último que escribió · {hace(p.ultimo.cuando, ahora, zona)}</p>
      <blockquote className="u-visita-ultimo-texto">{p.ultimo.texto}</blockquote>
      <Enlace href={`/panel/conversaciones/${v.chat}`}>Ver el chat</Enlace>
    </div>
  );
}

// --- Lo que ya vio y lo último que pasó -----------------------------------------------------------

/** Las que ya pasaron, con lo que dijo; aparte, las que tiene antes de esta y todavía no pasan. Si ninguna se hizo, no dice que las vio. */
export function LoQueYaVio({ v, zona, ahora }: Con) {
  const quien = primerNombre(v.cliente);
  const falta = (a: VisitaAnterior) => activa(a.estado) && Date.parse(a.inicio) > ahora.getTime();
  const [pasadas, faltan] = [v.antes.filter((a) => !falta(a)), v.antes.filter(falta).reverse()];
  const vistas = pasadas.filter((a) => a.estado === "realizada").length;
  const una = (a: VisitaAnterior) => {
    const estado = estadoDeVisita({ ...a, fin: a.inicio }, ahora);
    return (
      <li key={a.id} className="u-visita-antes-una">
        <div className="u-visita-antes-cabeza">
          <Enlace href={`/panel/agenda/visita/${a.id}`}>{a.casa ?? "Sin casa anotada"}</Enlace>
          {a.estado !== "realizada" && <Chip tono={estado.tono}>{estado.texto}</Chip>}
        </div>
        <p className="u-suave">{dia(a.inicio, ahora, zona)}</p>
        {a.comoFue ? <p className="u-visita-antes-dijo">{a.comoFue}</p> : a.estado === "realizada" && <p className="u-suave">No anotaste qué le pareció.</p>}
      </li>
    );
  };
  return (
    <Tarjeta titulo={pasadas.length > 0 && !vistas ? "Visitas anteriores" : "Lo que ya vio"} numero={vistas || null} className="u-visita-antes" sinRelleno={pasadas.length > 0}>
      {pasadas.length > 0 ? <ul className="u-visita-antes-lista">{pasadas.map(una)}</ul> : <p className="u-suave">{faltan.length ? "Todavía ninguna." : `Es la primera visita de ${quien} contigo.`}</p>}
      {faltan.length > 0 && (
        <div className="u-visita-antes-faltan">
          <h3>{faltan.length === 1 ? "Antes de esta tiene otra" : `Antes de esta tiene otras ${faltan.length}`}</h3>
          <ul className="u-visita-antes-lista">{faltan.map(una)}</ul>
        </div>
      )}
    </Tarjeta>
  );
}

const ICONO: Record<TipoActividad, Icono> = {
  llamada: IconoTelefono,
  mensaje: IconoEnviar,
  visita: IconoAgenda,
  nota: IconoLapiz,
  correo: IconoCorreo,
  etapa: IconoFlecha,
  oferta: IconoEstrella,
  cierre: IconoCheck,
  otro: IconoMas,
};

export function LoUltimoQuePaso({ v, historia, zona, ahora }: { v: VisitaAgenda; historia: Renglon[]; zona: string; ahora: Date }) {
  const [ultimo] = historia;
  if (!ultimo) return null;
  const dice = (r: Renglon) => sinPartirHora(textoDeHistoria(r.texto));
  return (
    <TarjetaPlegable titulo={`Lo último con ${primerNombre(v.cliente)}`} resumen={`${dice(ultimo)} · ${hace(ultimo.cuando, ahora, zona)}`} className="u-visita-historia" pie={<Enlace href={`/panel/clientes/${v.cliente.id}`}>Ver toda su historia</Enlace>}>
      <LineaTiempo eventos={historia.map((r, i) => ({ clave: `${r.cuando}-${i}`, Icono: ICONO[r.tipo] ?? IconoMas, tono: r.tipo === "visita" ? "morado" : "gris", titulo: dice(r), cuando: hace(r.cuando, ahora, zona) }))} />
    </TarjetaPlegable>
  );
}

// --- La casa --------------------------------------------------------------------------------------

export function QueCasa({ v, ficha, ahora, cambiable }: Con & { /** No está cancelada: la casa se puede cambiar. */ cambiable: boolean }) {
  const quien = primerNombre(v.cliente);
  const cliente = quienLaVe(v, ficha);
  const c = v.casa;
  if (!c) {
    const empezo = Date.parse(v.inicio) <= ahora.getTime();
    return (
      <Tarjeta titulo="Qué casa" id="casa" className="u-visita-casa">
        <Vacio
          Icono={IconoCasa}
          titulo={empezo || !cambiable ? "No se anotó qué casa era" : "Todavía no se sabe qué casa va a ver"}
          accion={
            cambiable && (
              <CambiarCasa id={v.id} casa={null} cliente={cliente} quien={quien} tipo="suave" yaFue={empezo}>
                Elegir la casa
              </CambiarCasa>
            )
          }
        >
          {cambiable && (empezo ? "Al elegirla, esta visita sale también en la ficha de esa casa." : "Con la casa te digo a qué hora salir.")}
        </Vacio>
      </Tarjeta>
    );
  }
  const casa = { ...c, ...ficha.casa };
  const datos = datosDeLaCasa(casa);
  const de = (clave: string) => datos.find((d) => d.clave === clave)?.texto ?? null;
  const medidas = datos.filter((d) => d.bloque === "medidas" && d.texto);
  const faltan = datos.filter((d) => d.texto === null && d.bloque !== "descripcion").map((d) => d.nombre.toLowerCase());
  const suPagina = `/panel/propiedades/${c.id}`;
  const metro = precioPorMetro(casa);
  const aviso = avisoDeCasa(c, { ...cliente, nombre: quien });
  return (
    <Tarjeta
      titulo="Qué casa"
      id="casa"
      className="u-visita-casa"
      accion={
        cambiable && (
          <CambiarCasa id={v.id} casa={c.id} cliente={cliente} quien={quien} tipo="liso" chico>
            Cambiar la casa
          </CambiarCasa>
        )
      }
      pie={
        <div className="u-visita-botones">
          <BotonEnlace href={suPagina} Icono={IconoCasa}>
            Ver la casa
          </BotonEnlace>
          <FichaPdf casa={c.id} />
        </div>
      }
    >
      <div className="u-visita-casa-caja">
        <div className="u-visita-foto">{c.portada ? <Miniatura src={c.portada} ancho={640} alt={`Foto de ${c.titulo}`} /> : <span className="u-suave">Sin fotos</span>}</div>
        <div className="u-visita-casa-texto">
          <p className="u-visita-casa-nombre">
            <Enlace href={suPagina}>{c.titulo}</Enlace>
          </p>
          <p className="u-suave">{[de("tipo"), de("operacion")?.toLowerCase(), c.codigo].filter(Boolean).join(" · ")}</p>
          {de("precio") && (
            <p className="u-visita-precio">
              <strong>{de("precio")}</strong>
              {metro && <span className="u-suave">{metro}</span>}
            </p>
          )}
          {de("zona") && <p>{de("zona")}</p>}
        </div>
      </div>
      {aviso && <Nota tono={aviso.tono}>{aviso.texto}</Nota>}
      {medidas.length > 0 && (
        <Datos columnas={medidas.length > 3 ? 4 : medidas.length === 3 ? 3 : 2}>
          {medidas.map((m) => (
            <Dato key={m.clave} nombre={m.nombre}>
              {m.texto}
            </Dato>
          ))}
        </Datos>
      )}
      {faltan.length > 0 && (
        <p className="u-suave">
          Le falta: {faltan.join(", ")}. <Enlace href={suPagina}>Completarla</Enlace>
        </p>
      )}
    </Tarjeta>
  );
}

/** Otra casa para el mismo viaje, por si esta no le gusta. */
export async function PlanB({ v, preparacion }: { v: VisitaAgenda; preparacion: Promise<Preparacion | null> }) {
  const quien = primerNombre(v.cliente);
  const p = await preparacion;
  const b = p?.planB;
  return (
    <Tarjeta titulo="Plan B" apoyo="Otra que le sirve, por si esta no le gusta." className="u-visita-planb" sinRelleno={!!b}>
      {b ? (
        <Lista etiqueta="Plan B">
          <Fila
            href={`/panel/propiedades/${b.id}`}
            izquierda={b.foto ? <Miniatura src={b.foto} ancho={120} className="u-miniatura" /> : <span className="u-miniatura" />}
            titulo={b.titulo}
            detalle={[b.precio ? precioEnTexto(b.precio, b.moneda, b.operacion) : null, b.zona, b.minutos !== null && v.casa ? `a ${b.minutos} min de esta` : null].filter(Boolean).join(" · ")}
          />
        </Lista>
      ) : !p ? (
        <p className="u-suave">No pude buscar otra casa. Vuelve a abrir esta pantalla.</p>
      ) : buscaVacia(v.cliente.busca) ? (
        <p className="u-suave">
          Para buscarle otra falta saber qué quiere {quien}. <Enlace href={`/panel/clientes/${v.cliente.id}#busca`}>Anotarlo</Enlace>
        </p>
      ) : (
        <p className="u-suave">No tienes otra casa que le sirva y que no haya visto.</p>
      )}
    </Tarjeta>
  );
}

/** En qué quedó: lo que se anotó después de la visita. */
export function ComoSalio({ v, children }: { v: VisitaAgenda; children: React.ReactNode }) {
  const falto = { realizada: "No anotaste qué le pareció.", no_asistio: "No anotaste por qué.", cancelada: "No anotaste por qué.", agendada: "", confirmada: "" }[v.estado];
  return (
    <Tarjeta titulo={v.estado === "realizada" ? "Cómo te fue" : NOMBRE_ESTADO[v.estado]} className="u-visita-salio">
      {v.comoFue ? <p className="u-visita-salio-texto">{v.comoFue}</p> : <p className="u-suave">{falto}</p>}
      <div className="u-visita-botones">{children}</div>
    </Tarjeta>
  );
}
