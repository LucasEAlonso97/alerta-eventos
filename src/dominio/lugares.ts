export type Lugar = {
  id: string;
  nombre: string;
  capacidad: number;
  idsExternos?: { thesportsdb?: string };
};

export const LUGARES: Lugar[] = [
  { id: "monumental", nombre: "Estadio Monumental", capacidad: 85000,
    idsExternos: { thesportsdb: "28463" } },
  { id: "platense", nombre: "Estadio de Platense", capacidad: 0,
    idsExternos: { thesportsdb: "20052" } },
  { id: "obras", nombre: "Estadio Obras", capacidad: 0 },
  { id: "defensores", nombre: "Estadio de Defensores de Belgrano", capacidad: 0 },
];