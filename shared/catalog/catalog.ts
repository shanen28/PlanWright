export interface CatalogItem {
  id: string;
  name: string;
  category: "living" | "bedroom" | "kitchen" | "bath" | "office";
  /** Default footprint width, depth and height in metres. */
  size: { w: number; d: number; h: number };
  color: string;
}

export const FURNITURE: readonly CatalogItem[] = [
  { id: "sofa-3", name: "Sofa (3-seat)", category: "living", size: { w: 2.1, d: 0.9, h: 0.85 }, color: "#6b7a8f" },
  { id: "armchair", name: "Armchair", category: "living", size: { w: 0.85, d: 0.85, h: 0.85 }, color: "#8f6b6b" },
  { id: "coffee-table", name: "Coffee table", category: "living", size: { w: 1.1, d: 0.6, h: 0.45 }, color: "#a67c52" },
  { id: "tv-unit", name: "TV unit", category: "living", size: { w: 1.6, d: 0.45, h: 0.5 }, color: "#4a4a4a" },
  { id: "bed-double", name: "Double bed", category: "bedroom", size: { w: 1.6, d: 2.0, h: 0.55 }, color: "#c9b8a0" },
  { id: "wardrobe", name: "Wardrobe", category: "bedroom", size: { w: 1.8, d: 0.6, h: 2.1 }, color: "#8b6f47" },
  { id: "nightstand", name: "Nightstand", category: "bedroom", size: { w: 0.5, d: 0.4, h: 0.5 }, color: "#a67c52" },
  { id: "dining-table", name: "Dining table", category: "kitchen", size: { w: 1.6, d: 0.9, h: 0.75 }, color: "#a67c52" },
  { id: "chair", name: "Chair", category: "kitchen", size: { w: 0.45, d: 0.45, h: 0.9 }, color: "#7a5c3e" },
  { id: "counter", name: "Kitchen counter", category: "kitchen", size: { w: 2.4, d: 0.6, h: 0.9 }, color: "#d8d8d8" },
  { id: "bathtub", name: "Bathtub", category: "bath", size: { w: 1.7, d: 0.75, h: 0.55 }, color: "#f2f2f2" },
  { id: "desk", name: "Desk", category: "office", size: { w: 1.4, d: 0.7, h: 0.75 }, color: "#b08968" },
];

export interface MaterialDef {
  id: string;
  name: string;
  color: string;
  roughness: number;
}

export const MATERIALS: readonly MaterialDef[] = [
  { id: "plaster", name: "Plaster", color: "#d9d4c7", roughness: 0.9 },
  { id: "brick", name: "Brick", color: "#a4523b", roughness: 0.85 },
  { id: "concrete", name: "Concrete", color: "#9aa0a6", roughness: 0.8 },
  { id: "timber", name: "Timber", color: "#b08968", roughness: 0.6 },
  { id: "glass", name: "Glass", color: "#a9d6e5", roughness: 0.05 },
  { id: "tile", name: "Tile", color: "#e8e4dc", roughness: 0.3 },
  { id: "roof-tile", name: "Roof tile", color: "#8c3b2e", roughness: 0.7 },
];

const furnitureById = new Map(FURNITURE.map((f) => [f.id, f]));
const materialById = new Map(MATERIALS.map((m) => [m.id, m]));

export const getFurniture = (id: string): CatalogItem | undefined => furnitureById.get(id);
export const getMaterial = (id: string | undefined): MaterialDef | undefined => (id ? materialById.get(id) : undefined);
