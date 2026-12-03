export type Lugar = {
  id: string;
  nombre: string;
  // Cuánto complica la zona un evento ahí, de 1 (poco) a 4 (muchísimo).
  // Es la base del cálculo de impacto (ver impacto.ts).
  pesoBase: 1 | 2 | 3 | 4;
  idsExternos?: {
    thesportsdb?: string; // idVenue
    indiehoy?: string;    // slug de https://indiehoy.com/lugares/<slug>/
  };
};

export const LUGARES: Lugar[] = [
  // ~85.000 personas: cualquier evento lleno corta todo el barrio
  { id: "monumental", nombre: "Estadio Monumental", pesoBase: 4,
    idsExternos: { thesportsdb: "28463", indiehoy: "estadio-river-plate" } },
  // Estadio mediano, en el límite con Vicente López
  { id: "platense", nombre: "Estadio de Platense", pesoBase: 2,
    idsExternos: { thesportsdb: "20052" } },
  // Estadio cubierto, unas miles de personas: se nota sobre Libertador
  { id: "obras", nombre: "Estadio Obras", pesoBase: 1,
    idsExternos: { indiehoy: "estadio-obras-sanitarias" } },
  { id: "defensores", nombre: "Estadio de Defensores de Belgrano", pesoBase: 1 },
];
