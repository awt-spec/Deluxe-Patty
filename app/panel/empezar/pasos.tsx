import { rutaAjustes } from "@/lib/panel/ajustes-secciones";
import type { PasoPuesta, PuestaLeida, RenglonPuesta } from "@/lib/panel/puesta";
import type { sesionConCorredor } from "@/lib/panel/sesion";
import { FormularioTemas, FormularioTono } from "../ajustes/asistente-campos";
import { horarioJunto } from "../ajustes/horario";
import { resumenHorario } from "../cerebro/resumen";
import { IconoFlecha } from "../iconos";
import { IlusCasas, IlusGoogle, IlusHorario, IlusPrecioFotos } from "../pasos/ilustraciones";
import { BotonEnlace, Enlace, Fila, Lista, Nota } from "../ui/piezas";

// Lo que trae cada paso de la puesta en marcha: lo que hay, lo que falta y dónde se hace.

export interface PropsPaso {
  corredor: Awaited<ReturnType<typeof sesionConCorredor>>["corredor"];
  datos: PuestaLeida;
  asistente: string;
}

export interface ContenidoPaso {
  titulo: string;
  Cuerpo: (p: PropsPaso) => React.ReactNode;
  Dibujo?: (p: { asistente: string }) => React.ReactNode;
  ayuda?: { p: string; r: string }[];
  /** Se guarda aquí mismo: ya trae su botón verde. */
  guarda?: boolean;
}

/** Cuántas casas incompletas se listan; las demás se ven en Mis casas. */
const A_LA_VISTA = 8;

const casasQueHay = (n: number) => (n === 1 ? "Tu casa disponible ya tiene" : `Tus ${n} casas disponibles ya tienen`);

export const PASOS: Record<PasoPuesta, ContenidoPaso> = {
  casas: {
    titulo: "Tus casas",
    Dibujo: IlusCasas,
    Cuerpo: ({ datos: { casas }, asistente }) => (
      <>
        <p>
          {casas.length > 0 && <strong>{casas.length === 1 ? "Tienes 1 casa disponible. " : `Tienes ${casas.length} casas disponibles. `}</strong>}
          {asistente} solo ofrece las que están en Mis casas. Cuéntale una con tus palabras y ella arma la ficha.
        </p>
        <div className="u-empezar-acciones">
          <BotonEnlace href="/panel/propiedades/nueva" tipo={casas.length ? undefined : "primario"} dataPatty="empezar-agregar-casa">
            {casas.length ? "Agregar otra casa" : "Agregar una casa"}
          </BotonEnlace>
          {casas.length > 0 && <Enlace href="/panel/propiedades">Ver mis casas</Enlace>}
        </div>
      </>
    ),
    ayuda: [
      { p: "Tengo muchas casas", r: "Empieza por las tres que más te preguntan. Las demás las agregas cuando puedas." },
      { p: "Mis casas ya están en mi sitio web", r: "Si tu sitio está conectado, llegan solas a Mis casas cada 10 minutos." },
    ],
  },
  fichas: {
    titulo: "Precio y fotos",
    Dibujo: IlusPrecioFotos,
    Cuerpo: ({ datos: { casas }, asistente }) => {
      const incompletas = casas.filter((c) => !c.precio || c.fotos === 0);
      if (!casas.length)
        return (
          <>
            <p>Primero agrega una casa: aquí verás a cuáles les falta el precio o las fotos.</p>
            <div className="u-empezar-acciones">
              <BotonEnlace href="/panel/propiedades/nueva" tipo="primario">
                Agregar una casa
              </BotonEnlace>
            </div>
          </>
        );
      if (!incompletas.length) return <p>{casasQueHay(casas.length)} precio y fotos.</p>;
      return (
        <>
          <p>Sin precio ni fotos, {asistente} no puede contestar lo primero que preguntan. Toca una casa para completarla.</p>
          <div className="u-empezar-casas" data-patty="empezar-incompletas">
            <Lista etiqueta="Casas sin precio o sin fotos">
              {incompletas.slice(0, A_LA_VISTA).map((c) => (
                <Fila
                  key={c.id}
                  href={`/panel/propiedades/${c.id}${c.fotos === 0 ? "#fotos" : ""}`}
                  titulo={c.titulo}
                  detalle={[c.codigo, !c.precio && "sin precio", c.fotos === 0 && "sin fotos"].filter(Boolean).join(" · ")}
                  derecha={<IconoFlecha tamano={18} />}
                />
              ))}
            </Lista>
          </div>
          {incompletas.length > A_LA_VISTA && (
            <p className="u-suave u-chico">
              Y {incompletas.length - A_LA_VISTA} más en <Enlace href="/panel/propiedades">Mis casas</Enlace>.
            </p>
          )}
        </>
      );
    },
    ayuda: [{ p: "Las fotos pesan mucho", r: "Súbelas desde el teléfono: se achican solas antes de subir." }],
  },
  horario: {
    titulo: "Cuándo recibes visitas",
    Dibujo: IlusHorario,
    Cuerpo: ({ datos: { horario }, asistente }) => {
      const dias = horarioJunto(resumenHorario(horario));
      return (
        <>
          <p>{asistente} solo ofrece visitas en estas horas y nunca encima de otra.</p>
          {dias.length > 0 && (
            <ul className="u-ajustes-pares u-ajustes-horas">
              {dias.map((h) => (
                <li key={h.dia} className="u-ajustes-fila-par">
                  <span>{h.dia}</span>
                  <span className="u-num">{h.texto}</span>
                </li>
              ))}
            </ul>
          )}
          <div className="u-empezar-acciones">
            <BotonEnlace href="/panel/agenda/horario" tipo={dias.length ? undefined : "primario"} dataPatty="empezar-horario">
              {dias.length ? "Cambiar mi horario" : "Poner mi horario"}
            </BotonEnlace>
          </div>
        </>
      );
    },
    ayuda: [{ p: "Un día no puedo", r: "En la Agenda, «Apartar tiempo» bloquea ese día o esas horas." }],
  },
  tono: {
    titulo: "Cómo escribe",
    guarda: true,
    Cuerpo: ({ corredor, asistente }) => <FormularioTono tono={corredor.tono ?? ""} asistente={asistente} lugar="empezar" />,
    ayuda: [{ p: "Ninguno se parece a mí", r: "Toca el más cercano y cambia el texto con tus palabras." }],
  },
  temas: {
    titulo: "Tus temas",
    guarda: true,
    Cuerpo: ({ corredor, asistente }) => (
      <>
        <p>
          Hay temas que prefieres contestar tú. Cuando un cliente los toca, {asistente} le dice que lo consulta y te avisa.
        </p>
        <FormularioTemas temas={corredor.reglas_escalamiento ?? []} asistente={asistente} lugar="empezar" />
      </>
    ),
  },
  google: {
    titulo: "Google",
    Dibujo: IlusGoogle,
    Cuerpo: ({ datos: { conexion } }) => (
      <>
        {conexion?.falla ? (
          <Nota tono="ambar">La conexión con {conexion.correo} falló: tus visitas no están pasando a tu calendario. Al volver a conectarla se arregla.</Nota>
        ) : (
          conexion && (
            <p>
              <strong className="u-empezar-correo">Conectado con {conexion.correo}.</strong>
            </p>
          )
        )}
        <ul className="u-empezar-puntos">
          <li>Tus visitas van a tu Google Calendar.</li>
          <li>Lo que ya tienes ocupado ahí no se ofrece a los clientes.</li>
          <li>Los correos de clientes te quedan contestados en Gmail, listos para que tú los mandes.</li>
          <li>Tu plan del día también te llega por correo.</li>
        </ul>
        <div className="u-empezar-acciones">
          {conexion && !conexion.falla ? (
            <Enlace href={`${rutaAjustes("resumen")}#google`}>Ver la conexión en Ajustes</Enlace>
          ) : (
            <a href="/api/google/conectar?volver=empezar" className="u-boton" data-tipo="primario" data-patty="empezar-google">
              {conexion ? "Volver a conectar" : "Conectar Google"}
            </a>
          )}
        </div>
      </>
    ),
    ayuda: [
      { p: "Google dice que la app no está verificada", r: "Toca «Configuración avanzada» y luego «Ir a…». Es tu propio panel." },
      { p: "No uso Gmail", r: "No pasa nada: este paso es opcional y lo demás funciona igual." },
    ],
  },
};

/** El estado en una palabra, para la etiqueta del paso y para lectores de pantalla. */
export const ESTADO_PASO: Record<RenglonPuesta["estado"], { texto: string; tono: "verde" | "ambar" | "gris" }> = {
  hecho: { texto: "Hecho", tono: "verde" },
  falta: { texto: "Falta", tono: "ambar" },
  opcional: { texto: "Opcional", tono: "gris" },
  revisar: { texto: "Revisar", tono: "ambar" },
};
