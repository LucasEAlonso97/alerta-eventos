// Lugares que nos importan. Las coordenadas y capacidades son aproximadas: completalas vos.
export type Lugar = {
  id: string;
  nombre: string;
  capacidad: number;
};

export const LUGARES: Lugar[] = [
  { id: "monumental", nombre: "Estadio Monumental", capacidad: 85000 },
  { id: "obras", nombre: "Estadio Obras", capacidad: 0 },       // TODO
  { id: "platense", nombre: "Estadio de Platense", capacidad: 0 }, // TODO
  { id: "defensores", nombre: "Estadio de Defensores de Belgrano", capacidad: 0 }, // TODO
];
