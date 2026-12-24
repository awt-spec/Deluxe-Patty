import { sinPartirHora } from "@/lib/crm/lista-clientes";
import { juntarApartado, semanaEnUnaFrase } from "@/lib/panel/horario-reglas";
import type { MiHorario } from "@/lib/panel/horario-datos";
import type { Corredor } from "@/lib/datos/tipos";
import { Cabecera, Pestanas } from "../../ui/piezas";
import "./horario.css";

// Mi horario es un solo lugar con tres partes. Cada una tiene su dirección de siempre (la guía de Patty, los avisos y los enlaces viejos
// llegan a la suya) y las tres abren con lo mismo: cómo está la semana, cuánto hay apartado y de dónde sale.

export type Parte = "dias" | "apartar" | "calendario";

export function CabeceraHorario({ parte, horario, corredor }: { parte: Parte; horario: Pick<MiHorario, "franjas" | "apartado">; corredor: Pick<Corredor, "zona_horaria" | "zona_base"> }) {
  const apartados = horario.apartado && juntarApartado(horario.apartado, corredor.zona_horaria).length;
  const semana = horario.franjas && sinPartirHora(semanaEnUnaFrase(horario.franjas));
  // En el teléfono la semana entera son tres renglones, y es lo primero que sale abajo: ahí solo se dice si no hay ningún día.
  const larga = !!horario.franjas?.length;
  const hechos = [
    larga ? null : semana,
    apartados ? `${apartados} ${apartados === 1 ? "rato apartado" : "ratos apartados"}` : null,
    corredor.zona_base ? `Sales de ${corredor.zona_base}` : "Falta decir de dónde sales",
  ];
  return (
    <>
      <Cabecera
        migas={[{ texto: "Agenda", href: "/panel/agenda" }, { texto: "Mi horario" }]}
        titulo="Mi horario"
        apoyo={
          <>
            {larga && <span className="u-solo-pc">{semana} · </span>}
            {hechos.filter(Boolean).join(" · ")}
          </>
        }
      />
      <Pestanas
        etiqueta="Partes de Mi horario"
        actual={parte}
        items={[
          { id: "dias", nombre: "Días y horas", href: "/panel/agenda/horario", dataPatty: "horario-dias" },
          { id: "apartar", nombre: "Apartar tiempo", href: "/panel/agenda/bloquear", numero: apartados || null, dataPatty: "horario-apartar" },
          { id: "calendario", nombre: "Mi calendario", href: "/panel/agenda/calendario", dataPatty: "horario-calendario" },
        ]}
      />
    </>
  );
}
