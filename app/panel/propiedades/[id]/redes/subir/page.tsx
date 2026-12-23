import type { Metadata } from "next";
import { Pagina } from "@/app/panel/ui/piezas";
import { enlaceWhatsAppConTexto } from "@/lib/anuncios/atribucion";
import { fotosPropias } from "@/lib/fotos/origen";
import { fotosParaRedes } from "@/lib/redes/fotos";
import { CabeceraRedes, MasDeEstaCasa } from "../cabecera";
import { casaParaRedes } from "../leer-casa";
import { SubirVideo } from "./guia";
import "../estudio.css";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  return { title: `${(await casaParaRedes((await params).id)).casa.titulo} · Cómo subirlo` };
}

// Con el video hecho: mandarlo directo a Instagram, WhatsApp o TikTok con «Compartir» del teléfono, y si no, paso a paso. El texto
// es el mismo de la pestaña Texto.
export default async function Subir({ params }: { params: Promise<{ id: string }> }) {
  const { corredor, casa, fotos, texto } = await casaParaRedes((await params).id);
  return (
    <Pagina>
      <CabeceraRedes casa={casa} subir />
      <SubirVideo
        d={{
          casa,
          corredorId: corredor.id,
          texto,
          conFotos: fotosParaRedes(fotos, corredor, fotosPropias).length > 0,
          // Con el código de la casa: el primer mensaje del cliente ya dice cuál le interesa.
          enlace: corredor.whatsapp_numero ? enlaceWhatsAppConTexto(corredor.whatsapp_numero, `Hola, me interesa la propiedad ${casa.codigo} que vi en redes.`) : null,
          asistente: corredor.nombre_asistente ?? "Patty",
          contestaSola: corredor.respuesta_automatica,
        }}
      />
      <MasDeEstaCasa casa={casa} />
    </Pagina>
  );
}
