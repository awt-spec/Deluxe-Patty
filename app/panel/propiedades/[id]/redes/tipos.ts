import type { Propiedad } from "@/lib/datos/tipos";
import type { ETIQUETA_ESTADO } from "@/lib/panel/formularios";
import type { OpcionFoto } from "@/lib/redes/fotos";
import type { DatosVideo } from "@/lib/redes/video";
import type { Colores } from "./dibujo";

export type Pestana = "imagen" | "video" | "texto";

/** Recuerda en este navegador lo que se lleva armado de esa parte; null: ya no hay nada que recordar. */
export type Guardar = (tipo: Pestana, valor: object | null) => void;

/** Lo de la ficha que sale en las piezas (y nada más: ni notas, ni comisión, ni clientes). */
export type CasaEstudio = Pick<
  Propiedad,
  "id" | "codigo" | "titulo" | "tipo" | "operacion" | "precio" | "moneda" | "zona" | "canton" | "habitaciones" | "banos" | "m2_construccion" | "m2_terreno" | "amenidades"
> & { estado: keyof typeof ETIQUETA_ESTADO };

export interface DatosEstudio {
  casa: CasaEstudio;
  corredorId: string;
  /** Los datos se cambian en el sitio web del corredor, no en la ficha. */
  delSitio: boolean;
  opciones: OpcionFoto[];
  /** La casa tiene fotos, pero no guardadas aquí: no se pueden usar. */
  fotosAjenas: boolean;
  /** El texto que sale de la ficha. */
  texto: string;
  /** "+506 8888 7777", o null si no hay número. */
  contacto: string | null;
  /** El nombre con que publica. */
  nombre: string;
  datosVideo: DatosVideo;
  colores: Colores;
  fondoLogo: string;
  logo: string | null;
  /** Si el corredor tiene marca propia (si no, el video usa colores neutros y el estilo Moderno). */
  conMarca: boolean;
  /** null si se puede mejorar fotos con IA; si no, por qué. */
  sinMejorar: string | null;
  /** Nombre de la asistente (corredores.nombre_asistente). */
  asistente: string;
  /** Cuenta de demostración: el chat lo entiende el código, sin IA. */
  demo: boolean;
}
