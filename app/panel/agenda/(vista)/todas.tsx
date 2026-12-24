import { activa, faltaAnotar, faltaConfirmar } from "@/lib/agenda/estado-visita";
import { diaLargo } from "@/lib/agenda/formato";
import { zonaDeCasa } from "@/lib/agenda/ruta";
import type { Corredor } from "@/lib/datos/tipos";
import { fechaCorta } from "@/lib/formato";
import type { VisitaAgenda } from "@/lib/panel/agenda-datos";
import { casasConVisitas, leerLista } from "@/lib/panel/agenda-lista";
import {
  comoSalio,
  cuantasEn,
  diaCorto,
  diaDe,
  enlaceAgenda,
  filtrar,
  haciaAdelante,
  mayuscula,
  nombreDe,
  nombreDeMes,
  otrasPestanas,
  SALIO,
  textoDeVisita,
  VER,
  vecesQueSeEnseno,
  verQue,
  type Ver,
} from "@/lib/panel/agenda-vista";
import { porAnotar } from "@/lib/panel/como-te-fue";
import { hora } from "@/lib/panel/formato-panel";
import { avisarleDe } from "@/lib/panel/visita-reglas";
import { IconoCasa } from "../../iconos";
import { EnlaceRapido } from "../../ui/enlace-rapido";
import { Enlace, Nota, Pestanas } from "../../ui/piezas";
import { Tabla, type ColumnaTabla, type FilaTabla } from "../../ui/tabla";
import { ComoTeFue } from "../como-te-fue";
import { BotonConfirmar, MenuVisita } from "./acciones-visita";
import { ConLoPuesto, ElegirCasa, EnOtrasPestanas } from "./filtros";
import { ChipVisita, dondeEs, opcionesDe, type PropsVista } from "./piezas";

// Todas las visitas en una tabla: las que vienen, las que faltan por confirmar o por anotar, las que pasaron y las que se cancelaron.

/** Valen también si se ven solo las de un mes, las de una casa o las de los últimos tres meses. */
const NADA: Record<Ver, string> = {
  proximas: "No hay visitas por venir.",
  sin_confirmar: "No hay ninguna sin confirmar.",
  sin_anotar: "No hay ninguna sin anotar.",
  pasadas: "No hay visitas pasadas.",
  canceladas: "No hay visitas canceladas.",
};

/** Hasta cuántas se encuentran sin buscar. */
const POCAS = 6;

export async function VistaTodas({ supabase, corredor, pedido, ahora, hoy }: PropsVista) {
  const [lista, casas] = await Promise.all([leerLista(supabase, corredor, pedido, hoy), casasConVisitas(supabase, corredor)]);
  const { visitas, casa, desde } = lista;
  const cuenta = cuantasEn(visitas, ahora);
  const ver = verQue(pedido.ver, cuenta);
  const deAqui = { vista: "lista" as const, mes: pedido.mes, casa: casa?.id, todo: pedido.todo };
  const suyas = filtrar(visitas, { ver }, ahora);
  const zonas = [...new Set(visitas.flatMap((v) => (v.casa ? (zonaDeCasa(v.casa) ?? []) : [])))].sort((a, b) => a.localeCompare(b, "es"));
  const vienen = haciaAdelante(ver);
  // Las de una casa ya son todas; las de un mes, las de ese mes.
  const hayAntes = !vienen && !casa && !pedido.mes;
  return (
    <>
      {pedido.casa && !casa && <Nota tono="ambar">Esa casa no está en Mis casas: te muestro todas las visitas.</Nota>}
      {(casa || pedido.mes) && (
        <div className="u-nota u-agenda-aviso" data-tono="azul">
          <IconoCasa tamano={18} />
          <span className="u-nota-texto">
            {casa && (
              <>
                <EnlaceRapido href={`/panel/propiedades/${casa.id}`} className="u-agenda-casa-titulo">
                  {casa.titulo}
                </EnlaceRapido>{" "}
                ({casa.codigo}). {vecesQueSeEnseno(visitas, ahora)}
              </>
            )}
            {!casa && pedido.mes && `Solo las de ${nombreDeMes(pedido.mes)}`}
            {casa && pedido.mes && `. Solo ${nombreDeMes(pedido.mes)}`}
          </span>
          <Enlace href={enlaceAgenda({ vista: "lista", ver })}>Ver todas las visitas</Enlace>
        </div>
      )}
      <div className="u-agenda-pestanas">
        <ConLoPuesto>
          <Pestanas
            etiqueta="Qué visitas ver"
            actual={ver}
            items={VER.map((v) => ({
              ...v,
              href: enlaceAgenda({ ...deAqui, ver: v.id }),
              numero: cuenta[v.id],
              tonoNumero: v.id.startsWith("sin_") && cuenta[v.id] > 0 ? ("ambar" as const) : undefined,
            }))}
          />
        </ConLoPuesto>
        {casas.length > 0 && (
          <span className="u-solo-pc">
            <ElegirCasa casas={casas} actual={casa?.id ?? null} />
          </span>
        )}
      </div>
      {/* Con pocas, en el teléfono sobra el buscador: la lista entera ya está a la vista. */}
      <section className="u-tarjeta u-agenda-todas" data-vienen={vienen ? "si" : undefined} data-pocas={suyas.length <= POCAS ? "si" : undefined} data-ninguna={suyas.length ? undefined : "si"} aria-label={VER.find((v) => v.id === ver)!.nombre}>
        <Tabla
          key={[ver, casa?.id, pedido.mes, pedido.todo].join()}
          etiqueta="Visitas"
          unidad={["visita", "visitas"]}
          buscar="Nombre, casa, teléfono o código"
          sinResultados={suyas.length ? "Ninguna visita coincide con eso." : NADA[ver]}
          ordenInicial={{ clave: "cuando", direccion: vienen ? "asc" : "desc" }}
          filtros={[
            ...(zonas.length > 1 ? [{ clave: "zona", todos: "Zona", opciones: zonas.map((z) => ({ valor: z, nombre: z })) }] : []),
            ...(ver === "pasadas" ? [{ clave: "estado", todos: "Cómo salió", opciones: SALIO }] : []),
          ]}
          columnas={columnas(vienen)}
          filas={suyas.map((v) => fila(v, { corredor, ahora, hoy, ver }))}
        />
        <EnOtrasPestanas otras={otrasPestanas(visitas, ver, ahora).map(({ id, ...otra }) => ({ ...otra, href: enlaceAgenda({ ...deAqui, ver: id }) }))} />
        {hayAntes && (
          <div className="u-agenda-antes">
            <span>{pedido.todo ? "Las de los últimos cinco años." : `Desde el ${fechaCorta(desde)}.`}</span>
            {!pedido.todo && (
              <ConLoPuesto>
                <Enlace href={enlaceAgenda({ ...deAqui, ver, todo: true })}>Ver las de antes</Enlace>
              </ConLoPuesto>
            )}
          </div>
        )}
      </section>
      {/* En el teléfono, al final: arriba le quitaría el sitio a la lista. */}
      {casas.length > 0 && (
        <div className="u-agenda-de-casa u-solo-tel">
          <span>¿Cuántas veces la has enseñado?</span>
          <ElegirCasa casas={casas} actual={casa?.id ?? null} />
        </div>
      )}
    </>
  );
}

/** Los anchos, y cuál se esconde con poco espacio, van en agenda.css, por su orden: si se cambia aquí, se cambia allá. */
const columnas = (vienen: boolean): ColumnaTabla[] => [
  { clave: "cuando", titulo: "Día y hora", orden: vienen ? "asc" : "desc" },
  { clave: "cliente", titulo: "Cliente", orden: "asc", tel: "no" },
  { clave: "casa", titulo: "Casa", orden: "asc", tel: "no" },
  { clave: "zona", titulo: "Zona", orden: "asc", tel: "no" },
  { clave: "estado", titulo: "Estado", orden: "asc", tel: "arriba" },
  { clave: "salio", titulo: vienen ? "Qué falta" : "Cómo salió", tel: "todo" },
  { clave: "mas", titulo: "Más", lado: "derecha", tel: "no" },
];

function fila(v: VisitaAgenda, { corredor, ahora, hoy, ver }: { corredor: Corredor; ahora: Date; hoy: string; ver: Ver }): FilaTabla {
  const zona = corredor.zona_horaria;
  const nombre = nombreDe(v.cliente);
  const href = `/panel/agenda/visita/${v.id}`;
  const fecha = diaDe(v.inicio, zona);
  const dia = `${mayuscula(diaCorto(fecha))} ${MES[Number(fecha.slice(5, 7)) - 1]}${fecha.slice(0, 4) === hoy.slice(0, 4) ? "" : ` ${fecha.slice(0, 4)}`}`;
  const cuando = `${dia} · ${hora(v.inicio, zona)}`;
  // Lo que oye quien no ve la pantalla: la misma persona puede salir dos veces en la lista, y sus botones se llamarían igual.
  const diaEntero = diaLargo(new Date(v.inicio), zona);
  const cual = `${nombre}, ${diaEntero}`;
  const donde = v.casa && zonaDeCasa(v.casa);
  const anotar = faltaAnotar(v, ahora);
  return {
    id: v.id,
    href,
    texto: textoDeVisita(v),
    orden: { cuando: Date.parse(v.inicio), cliente: nombre, casa: v.casa?.titulo ?? null, zona: donde, estado: ORDEN[v.estado] },
    filtros: { ...(donde ? { zona: donde } : {}), ...(comoSalio(v, ahora) ? { estado: comoSalio(v, ahora)! } : {}) },
    celdas: {
      cuando: (
        <span className="u-agenda-fila">
          <EnlaceRapido href={href} className="u-tabla-principal-enlace">
            <span className="u-solo-pc">{dia}</span>
            <span className="u-solo-tel">{nombre}</span>
            <span className="u-oculto u-solo-pc">, visita con {nombre}</span>
            <span className="u-oculto u-solo-tel">, {diaEntero}</span>
          </EnlaceRapido>
          <span className="u-fila-detalle u-solo-pc">{hora(v.inicio, zona)}</span>
          <span className="u-fila-detalle u-solo-tel">{cuando}</span>
          <span className="u-fila-detalle u-solo-tel">{dondeEs(v)}</span>
        </span>
      ),
      cliente: (
        <span className="u-agenda-fila">
          <EnlaceRapido href={`/panel/clientes/${v.cliente.id}`} className="u-agenda-fila-enlace">
            {nombre}
          </EnlaceRapido>
          <span className="u-fila-detalle u-agenda-casa-aqui">{dondeEs(v)}</span>
        </span>
      ),
      casa: v.casa ? (
        <span className="u-agenda-fila">
          <EnlaceRapido href={`/panel/propiedades/${v.casa.id}`} className="u-agenda-fila-enlace">
            {v.casa.titulo}
          </EnlaceRapido>
          <span className="u-fila-detalle">
            {v.casa.codigo}
            {donde && <span className="u-agenda-zona-aqui"> · {donde}</span>}
          </span>
        </span>
      ) : (
        <span className="u-suave">Sin casa anotada</span>
      ),
      zona: donde ?? <span className="u-suave">{v.casa ? "Falta la zona" : ""}</span>,
      estado: <ChipVisita v={v} ahora={ahora} />,
      // En el teléfono, un botón por fila deja la lista a la mitad: se confirman y se anotan en su pestaña, o al abrirlas.
      salio: (
        <>
          <span className="u-solo-pc u-agenda-estado-aqui">
            <ChipVisita v={v} ahora={ahora} />
          </span>
          {anotar ? (
            <span className={ver === "sin_anotar" ? undefined : "u-solo-pc"}>
              <ComoTeFue visita={porAnotar({ ...v, cliente: { id: v.cliente.id, nombre } }, zona)} tipo="suave" chico etiqueta={`¿Cómo te fue? ${cual}`} />
            </span>
          ) : faltaConfirmar(v, ahora) ? (
            <span className={ver === "sin_confirmar" ? undefined : "u-solo-pc"}>
              <BotonConfirmar id={v.id} nombre={cual} avisarle={avisarleDe("confirmar", v, corredor, ahora)} />
            </span>
          ) : v.comoFue && !activa(v.estado) ? (
            <span className="u-agenda-como-fue">{v.comoFue}</span>
          ) : v.estado === "realizada" ? (
            <span className="u-solo-pc">
              <ComoTeFue visita={porAnotar({ ...v, cliente: { id: v.cliente.id, nombre } }, zona)} className="u-enlace" etiqueta={`¿Qué le pareció? Visita con ${cual}`}>
                ¿Qué le pareció?
              </ComoTeFue>
            </span>
          ) : null}
        </>
      ),
      mas: <MenuVisita v={{ ...opcionesDe(v, corredor, ahora), nombre: cual }} />,
    },
  };
}

const MES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
const ORDEN: Record<VisitaAgenda["estado"], number> = { agendada: 0, confirmada: 1, realizada: 2, no_asistio: 3, cancelada: 4 };
