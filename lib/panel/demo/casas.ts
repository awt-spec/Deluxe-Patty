import { ID_DEMO, idCasa, type Reloj } from "./tiempo";

// Las 14 casas de la demo. Todo es ficticio. Las fotos son de Unsplash (licencia libre), revisadas una por una para
// que correspondan a la ficha. A propósito, una no tiene fotos (13), una no tiene precio (11) y una no tiene
// descripción (10): así se ven los avisos del panel.

/** Único servidor de las fotos de ejemplo: lo único que la demo deja copiar al bucket. */
export const HOST_FOTOS_DEMO = "images.unsplash.com";

export type FotoDemo = { url: string; orden: number; mejorada_url?: string };

const direccion = (id: string, ajustes = "") => `https://${HOST_FOTOS_DEMO}/photo-${id}?w=1200&q=70&auto=format&fit=crop${ajustes}`;
/** Con `luz`, la foto lleva además su versión mejorada: la misma imagen con más luz y color (la ajusta Unsplash). */
const foto = (id: string, orden: number, luz = false): FotoDemo => ({
  url: direccion(id),
  orden,
  ...(luz ? { mejorada_url: direccion(id, "&bri=8&con=12&sat=18&vib=22") } : {}),
});
const fotos = (...ids: string[]) => ids.map((id, i) => foto(id, i + 1));

type Tipo = "casa" | "apartamento" | "lote" | "local" | "finca";
type Estado = "activa" | "reservada" | "vendida" | "alquilada" | "inactiva";

/** `creada` y `movida`: hace cuántos días se cargó y se tocó por última vez. */
interface FichaDemo {
  titulo: string;
  tipo: Tipo;
  operacion: "venta" | "alquiler";
  precio: number | null;
  moneda: "USD" | "CRC";
  provincia: string;
  canton: string;
  distrito: string | null;
  zona: string;
  habitaciones: number | null;
  banos: number | null;
  m2_construccion: number | null;
  m2_terreno: number | null;
  descripcion: string | null;
  amenidades: string[];
  fotos: FotoDemo[];
  estado: Estado;
  creada: number;
  movida: number;
}

const FICHAS: FichaDemo[] = [
  {
    titulo: "Casa contemporánea con vista al valle", tipo: "casa", operacion: "venta", precio: 1250000, moneda: "USD",
    provincia: "San José", canton: "Escazú", distrito: "San Antonio", zona: "Escazú",
    habitaciones: 4, banos: 4.5, m2_construccion: 520, m2_terreno: 1100,
    descripcion: "Casa de líneas limpias en condominio cerrado, con piscina, jardín y vista abierta al Valle Central. La sala y el comedor se abren por completo a la terraza; la habitación principal tiene vestidor y baño con doble lavatorio. Cochera para cuatro carros y cuarto de servicio con entrada aparte.",
    amenidades: ["piscina", "vista al valle", "cuarto de servicio", "seguridad 24/7", "4 parqueos"],
    fotos: fotos("1613490493576-7fde63acd811", "1560448204-e02f11c3d0e2", "1613545325278-f24b0cae1224", "1507089947368-19c1da9775ae", "1505693416388-ac5ce068fe85", "1564540583246-934409427776"),
    estado: "activa", creada: 172, movida: 3,
  },
  {
    titulo: "Apartamento amueblado en torre con amenidades", tipo: "apartamento", operacion: "alquiler", precio: 2800, moneda: "USD",
    provincia: "San José", canton: "Santa Ana", distrito: "Pozos", zona: "Santa Ana",
    habitaciones: 2, banos: 2, m2_construccion: 145, m2_terreno: null,
    descripcion: "Apartamento amueblado con balcón, cerca de centros comerciales y de la ruta 27. Cocina equipada, línea blanca completa, aire acondicionado en las habitaciones y bodega. El precio incluye el mantenimiento.",
    amenidades: ["amueblado", "gimnasio", "piscina", "2 parqueos", "bodega"],
    fotos: fotos("1522708323590-d24dbb6b0267", "1484154218962-a197022b5858", "1540518614846-7eded433c457", "1552321554-5fefe8c9ef14", "1580041065738-e72023775cdc"),
    estado: "activa", creada: 104, movida: 6,
  },
  {
    titulo: "Lote plano en condominio", tipo: "lote", operacion: "venta", precio: 340000, moneda: "USD",
    provincia: "San José", canton: "Mora", distrito: "Colón", zona: "Ciudad Colón",
    habitaciones: null, banos: null, m2_construccion: null, m2_terreno: 2400,
    descripcion: "Lote plano con servicios, listo para construir. Está en un condominio con acceso controlado, calles de concreto y cableado subterráneo; el reglamento permite casa de dos plantas y hasta 60 % de cobertura.",
    amenidades: ["agua y luz", "acceso controlado", "cableado subterráneo"],
    fotos: fotos("1500382017468-9049fed747ef"),
    estado: "activa", creada: 166, movida: 16,
  },
  {
    titulo: "Casa familiar con jardín", tipo: "casa", operacion: "venta", precio: 690000, moneda: "USD",
    provincia: "Heredia", canton: "Belén", distrito: "La Ribera", zona: "Belén",
    habitaciones: 3, banos: 3, m2_construccion: 310, m2_terreno: 600,
    descripcion: "Casa de una planta con jardín amplio, cerca de colegios bilingües. Tiene sala de tele, oficina, terraza techada con área de parrilla y bodega. Calle sin salida y muy tranquila.",
    amenidades: ["jardín", "terraza", "bodega", "oficina", "3 parqueos"],
    fotos: fotos("1592595896551-12b371d546d5", "1560185127-6ed189bf02f4", "1560185007-cde436f6a4d0", "1556912172-45b7abe8b7e1"),
    estado: "reservada", creada: 88, movida: 12,
  },
  {
    titulo: "Casa nueva de dos plantas en Río Oro", tipo: "casa", operacion: "venta", precio: 985000, moneda: "USD",
    provincia: "San José", canton: "Santa Ana", distrito: "Uruca", zona: "Río Oro",
    habitaciones: 4, banos: 4.5, m2_construccion: 430, m2_terreno: 780,
    descripcion: "Casa a estrenar, de diseño moderno, con sala que se abre a la terraza, cocina con isla y comedor para diez personas. Las cuatro habitaciones están en la segunda planta y cada una tiene su baño. Queda a ocho minutos de la ruta 27.",
    amenidades: ["a estrenar", "terraza", "cocina con isla", "paneles solares", "4 parqueos"],
    fotos: [
      ...fotos("1600585154340-be6161a56a0c", "1600607688969-a5bfcd646154", "1600585152915-d208bec867a1"),
      foto("1600585152220-90363fe7e115", 4, true),
      ...["1600607687920-4e2a09cf159d", "1604014237800-1c9102c219da", "1600607687644-c7171b42498f", "1600607688066-890987f18a86", "1600585154526-990dced4db0d"].map((id, i) => foto(id, i + 5)),
    ],
    estado: "activa", creada: 8, movida: 1,
  },
  {
    titulo: "Apartamento remodelado frente al parque", tipo: "apartamento", operacion: "venta", precio: 255000, moneda: "USD",
    provincia: "San José", canton: "San José", distrito: "Pavas", zona: "Rohrmoser",
    habitaciones: 2, banos: 2, m2_construccion: 112, m2_terreno: null,
    descripcion: "Segundo piso remodelado hace un año, con cocina abierta, piso de madera y balcón. A tres cuadras del bulevar, con supermercado y farmacia a pie.",
    amenidades: ["remodelado", "balcón", "1 parqueo", "bodega"],
    fotos: fotos("1515263487990-61b07816b324", "1554995207-c18c203602cb", "1588854337236-6889d631faa8", "1595526114035-0d45ed16cfbf"),
    estado: "vendida", creada: 120, movida: 24,
  },
  {
    titulo: "Villa blanca con piscina en Lindora", tipo: "casa", operacion: "venta", precio: 1490000, moneda: "USD",
    provincia: "San José", canton: "Santa Ana", distrito: "Pozos", zona: "Lindora",
    habitaciones: 5, banos: 5.5, m2_construccion: 610, m2_terreno: 1350,
    descripcion: "Villa de dos plantas alrededor de la piscina, con sala de doble altura, cocina de granito y habitación principal con tina. Condominio de doce casas con seguridad todo el día y salida directa a Lindora.",
    amenidades: ["piscina", "terraza", "tina", "seguridad 24/7", "cuarto de servicio", "6 parqueos"],
    fotos: fotos("1613977257592-4871e5fcd7c4", "1613977257363-707ba9348227", "1618221195710-dd6b41faaea6", "1600566752229-250ed79470f8", "1616594039964-ae9021a400a0", "1600566752355-35792bedcfea"),
    estado: "activa", creada: 2, movida: 0,
  },
  {
    titulo: "Casa moderna cerca de Plaza del Sol", tipo: "casa", operacion: "venta", precio: 185000000, moneda: "CRC",
    provincia: "San José", canton: "Curridabat", distrito: "Curridabat", zona: "Curridabat",
    habitaciones: 3, banos: 2.5, m2_construccion: 228, m2_terreno: 260,
    descripcion: "Casa de dos plantas en residencial con aguja, con sala, comedor aparte, cocina amplia y patio de luz. La habitación principal tiene balcón. Precio en colones; se puede financiar con banco público.",
    amenidades: ["residencial con aguja", "patio", "balcón", "2 parqueos"],
    fotos: fotos("1600047509807-ba8f99d2cdde", "1616137466211-f939a420be84", "1617806118233-18e1de247200", "1600489000022-c2086d79f9d4", "1560185893-a55cbc8c57e8"),
    estado: "activa", creada: 9, movida: 2,
  },
  {
    titulo: "Casa con corredor en Barva de Heredia", tipo: "casa", operacion: "venta", precio: 98500000, moneda: "CRC",
    provincia: "Heredia", canton: "Barva", distrito: "Barva", zona: "Barva",
    habitaciones: 3, banos: 2, m2_construccion: 165, m2_terreno: 340,
    descripcion: "Casa de una planta con corredor al frente, buen patio y clima fresco. A cinco minutos del parque de Barva y con bus a la puerta. Escritura al día.",
    amenidades: ["corredor", "patio", "2 parqueos"],
    fotos: fotos("1625602812206-5ec545ca1231", "1560449752-3fd4bdbe7df0", "1560448075-bb485b067938"),
    estado: "vendida", creada: 150, movida: 60,
  },
  {
    titulo: "Local comercial a pie de calle", tipo: "local", operacion: "alquiler", precio: 1250000, moneda: "CRC",
    provincia: "San José", canton: "Escazú", distrito: "Escazú", zona: "Escazú",
    habitaciones: null, banos: 1, m2_construccion: 86, m2_terreno: null,
    descripcion: null,
    amenidades: ["vitrina a la calle", "1 baño", "bodega"],
    fotos: fotos("1528698827591-e19ccd7bc23d", "1567401893414-76b7b1e5a7a5", "1555529771-835f59fc5efe"),
    estado: "activa", creada: 60, movida: 21,
  },
  {
    titulo: "Finca con casa de madera y naciente", tipo: "finca", operacion: "venta", precio: null, moneda: "USD",
    provincia: "Alajuela", canton: "Atenas", distrito: "Santa Eulalia", zona: "Atenas",
    habitaciones: 3, banos: 2, m2_construccion: 180, m2_terreno: 42000,
    descripcion: "Finca de cuatro hectáreas con casa de madera en la loma, potrero, bosque y una naciente inscrita. Camino de lastre en buen estado, a quince minutos del centro de Atenas. El dueño pidió no publicar el precio: se conversa con cada interesado.",
    amenidades: ["naciente", "potrero", "bosque", "casa de madera"],
    fotos: fotos("1558036117-15d82a90b9b1", "1501854140801-50d01698950b", "1500595046743-cd271d694d30", "1441974231531-c6227db76b6e"),
    estado: "reservada", creada: 76, movida: 9,
  },
  {
    titulo: "Apartamento frente al mar en Jacó", tipo: "apartamento", operacion: "venta", precio: 385000, moneda: "USD",
    provincia: "Puntarenas", canton: "Garabito", distrito: "Jacó", zona: "Jacó",
    habitaciones: 2, banos: 2, m2_construccion: 128, m2_terreno: null,
    descripcion: "Apartamento en edificio frente a la playa, con piscina, salida directa a la arena y vigilancia. Se vendió amueblado, con reservas de alquiler ya en curso.",
    amenidades: ["frente al mar", "piscina", "amueblado", "1 parqueo"],
    fotos: fotos("1512915922686-57c11dde9b6b", "1520250497591-112f2f40a3f4", "1628592102751-ba83b0314276", "1582719478250-c89cae4dc85b", "1507525428034-b723cf961d3e"),
    estado: "vendida", creada: 178, movida: 110,
  },
  {
    titulo: "Casa en esquina, recién captada", tipo: "casa", operacion: "venta", precio: 215000, moneda: "USD",
    provincia: "San José", canton: "Moravia", distrito: "San Vicente", zona: "Moravia",
    habitaciones: 3, banos: 2, m2_construccion: 190, m2_terreno: 280,
    descripcion: "Casa esquinera de dos plantas, con cochera techada y local pequeño al frente. Falta coordinar con la dueña el día de las fotos antes de ofrecerla.",
    amenidades: ["esquinera", "cochera techada", "local al frente"],
    fotos: [],
    estado: "inactiva", creada: 15, movida: 14,
  },
  {
    titulo: "Casa con piscina y jardín en Guachipelín", tipo: "casa", operacion: "alquiler", precio: 3500, moneda: "USD",
    provincia: "San José", canton: "Escazú", distrito: "San Rafael", zona: "Guachipelín",
    habitaciones: 3, banos: 3.5, m2_construccion: 340, m2_terreno: 620,
    descripcion: "Casa de estilo moderno con piscina, sala abierta al jardín y cuarto de servicio. Se alquila con línea blanca; el jardinero y el mantenimiento de la piscina van incluidos.",
    amenidades: ["piscina", "jardín", "línea blanca", "cuarto de servicio", "3 parqueos"],
    fotos: fotos("1600566753190-17f0baa2a6c3", "1600566753086-00f18fb6b3ea", "1600566753151-384129cf4e3e", "1600573472591-ee6b68d14c68", "1600573472592-401b489a3cdc"),
    estado: "alquilada", creada: 96, movida: 4,
  },
];

export const codigoCasa = (n: number) => `DEMO-${String(n).padStart(2, "0")}`;
/** Ficha por número (1 = DEMO-01). */
export const casaDemo = (n: number) => FICHAS[n - 1];
export const TOTAL_CASAS = FICHAS.length;

/** Filas de `propiedades`, de la que se movió hace más a la más reciente. */
export function casasDemo(r: Reloj) {
  return FICHAS.map(({ creada, movida, ...ficha }, i) => ({
    id: idCasa(i + 1),
    corredor_id: ID_DEMO,
    codigo: codigoCasa(i + 1),
    ...ficha,
    created_at: r.a(-creada, 9, 20).toISOString(),
    updated_at: (movida === 0 ? r.hace(95) : r.a(-movida, 15, 10 + i)).toISOString(),
  }));
}
