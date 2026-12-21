import { templates, type Template } from "./templates";
import { creativeTools } from "./toolkit";

// Mix media and palettes across the opening row.
const first = ["orbit", "liquid", "terrain", "tiles"];
const examples = [
  ...first.map((id) => templates.find((item) => item.id === id)!),
  ...templates.filter(
    (item) => !first.includes(item.id) && item.id !== "blank",
  ),
];
export function featuredStarters(offset: number) {
  const start =
    Number.isSafeInteger(offset) && offset >= 0 ? offset % examples.length : 0;
  return Array.from(
    { length: Math.min(4, examples.length) },
    (_, index) => examples[(start + index) % examples.length],
  );
}
export function nextFeaturedOffset(offset: number) {
  return (
    ((Number.isSafeInteger(offset) && offset >= 0 ? offset : 0) + 4) %
    examples.length
  );
}

export function categoryName(category: string) {
  return category === "3D · WEBGL"
    ? "3D · WebGL"
    : category[0] + category.slice(1).toLowerCase();
}

export function findStarters(
  query: string,
  category: string,
  offset: number,
): Template[] {
  const terms = query.toLowerCase().trim().split(/\s+/);
  const featured = featuredStarters(offset);
  return [
    ...featured,
    ...templates.filter((item) => !featured.includes(item)),
  ].filter((item) => {
    if (category && item.category !== category) return false;
    const tool = creativeTools.find((tool) => tool.example === item.id);
    const text = [
      item.name,
      item.category,
      item.description,
      item.id,
      tool?.name,
    ]
      .join(" ")
      .toLowerCase();
    return terms.every((term) => text.includes(term));
  });
}
