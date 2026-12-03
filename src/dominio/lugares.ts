export type Lugar = {
  id: string;
  nombre: string;
  capacidad: number;
  idsExternos?: {
    thesportsdb?: string; // idVenue
    indiehoy?: string;    // slug de https://indiehoy.com/lugares/<slug>/
  };
};

export const LUGARES: Lugar[] = [
  { id: "monumental", nombre: "Estadio Monumental", capacidad: 85000,
    idsExternos: { thesportsdb: "28463", indiehoy: "estadio-river-plate" } },
  { id: "platense", nombre: "Estadio de Platense", capacidad: 0,
    idsExternos: { thesportsdb: "20052" } },
  { id: "obras", nombre: "Estadio Obras", capacidad: 0,
    idsExternos: { indiehoy: "estadio-obras-sanitarias" } },
  { id: "defensores", nombre: "Estadio de Defensores de Belgrano", capacidad: 0 },
];
