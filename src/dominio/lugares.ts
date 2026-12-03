export type Lugar = {
  id: string;
  nombre: string;
  // Cuánto complica la zona un evento ahí, de 1 (poco) a 4 (muchísimo).
  // Es la base del cálculo de impacto (ver impacto.ts).
  pesoBase: 1 | 2 | 3 | 4;
  idsExternos?: {
    thesportsdb?: string; // idVenue
    indiehoy?: string; // slug de https://indiehoy.com/lugares/<slug>/
  };
};

export const LUGARES: Lugar[] = [
  // ~85.000 personas: cualquier evento lleno corta todo el barrio
  {
    id: "monumental",
    nombre: "Estadio Monumental",
    pesoBase: 4,
    idsExternos: { thesportsdb: "28463", indiehoy: "estadio-river-plate" },
  },
  // ~28.500 personas, cruzando la General Paz
  { id: "platense", nombre: "Estadio de Platense", pesoBase: 2, idsExternos: { thesportsdb: "20052" } },
  // Al lado del Monumental: festivales al aire libre
  {
    id: "hipico",
    nombre: "Estadio Hípico Argentino",
    pesoBase: 2,
    idsExternos: { indiehoy: "estadio-hipico-argentino" },
  },
  // Costanera, Núñez: festivales
  {
    id: "parque-ninos",
    nombre: "Parque de los Niños",
    pesoBase: 2,
    idsExternos: { indiehoy: "parque-de-los-ninos" },
  },
  // Libertador al 5600
  {
    id: "club-ciudad",
    nombre: "Club Ciudad de Buenos Aires",
    pesoBase: 2,
    idsExternos: { indiehoy: "club-ciudad-de-buenos-aires" },
  },
  // Estadio cubierto, ~4.700 personas en recitales: se nota sobre Libertador
  {
    id: "obras",
    nombre: "Estadio Obras",
    pesoBase: 1,
    idsExternos: { indiehoy: "estadio-obras-sanitarias" },
  },
  // Villa Martelli: festivales grandes, pero más lejos
  { id: "tecnopolis", nombre: "Tecnópolis", pesoBase: 1, idsExternos: { indiehoy: "tecnopolis" } },
  // Estadio Juan Pasquale, en el mismo Núñez
  {
    id: "defensores",
    nombre: "Estadio de Defensores de Belgrano",
    pesoBase: 1,
    idsExternos: { thesportsdb: "20039" },
  },
];
