import type { Metadata } from "next";
import { Pagina } from "@/app/panel/ui/piezas";
import { telefonoBonito } from "@/lib/crm/perfil";
import { fotosPropias } from "@/lib/fotos/origen";
import { fotosParaRedes, opcionesDeFoto } from "@/lib/redes/fotos";
import { datosDelVideo } from "@/lib/redes/video";
import { esCodigoDelSitio } from "@/lib/sitio/casa-del-sitio";
import { CabeceraRedes, MasDeEstaCasa } from "./cabecera";
import { Estudio } from "./estudio";
import { casaParaRedes } from "./leer-casa";
import "./estudio.css";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  return { title: `${(await casaParaRedes((await params).id)).casa.titulo} · Para redes` };
}

// Estudio de una casa para redes: Imagen (el post y la historia con la foto elegida), Video (con las fotos reales, armado en el
// teléfono) y Texto (para cambiarlo a mano o con IA). El precio y los datos salen siempre de la ficha.

const COLORES_NEUTROS = { principal: "#00A884", soporte: "#667781", profundo: "#111B21", base: "#FFFFFF" };

export default async function Redes({ params }: { params: Promise<{ id: string }> }) {
  const { corredor, casa, fotos, texto } = await casaParaRedes((await params).id);
  const opciones = opcionesDeFoto(fotosParaRedes(fotos, corredor, fotosPropias));
  const marca = corredor.marca;
  const contacto = corredor.whatsapp_numero ? telefonoBonito(corredor.whatsapp_numero) : null;
  const nombre = marca?.nombre ?? corredor.nombre;
  const sinMejorar =
    corredor.activo === false
      ? "En la demostración no se mejoran fotos."
      : corredor.imagenes_activas === false
        ? "Las imágenes con IA están apagadas para tu cuenta."
        : !process.env.OPENAI_API_KEY
          ? "Mejorar fotos con IA todavía no está activado en tu cuenta."
          : null;

  return (
    <Pagina>
      <CabeceraRedes casa={casa} />
      <Estudio
        d={{
          casa,
          corredorId: corredor.id,
          delSitio: esCodigoDelSitio(casa.codigo),
          opciones,
          fotosAjenas: opciones.length === 0 && fotos.length > 0,
          texto,
          contacto,
          nombre,
          datosVideo: datosDelVideo(casa, contacto, nombre),
          colores: marca?.colores ?? COLORES_NEUTROS,
          fondoLogo: marca?.fondoLogo ?? marca?.colores.profundo ?? COLORES_NEUTROS.profundo,
          logo: !marca?.logoSobreProfundo ? null : /^https:\/\//.test(marca.logoSobreProfundo) ? marca.logoSobreProfundo : `/panel/propiedades/${casa.id}/redes/foto?logo=1`,
          conMarca: !!marca,
          sinMejorar,
          asistente: corredor.nombre_asistente ?? "Patty",
          demo: corredor.activo === false,
        }}
      />
      <MasDeEstaCasa casa={casa} />
    </Pagina>
  );
}
