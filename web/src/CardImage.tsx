import { useState } from "react";
import { imagePath } from "./api.ts";

export const formatEur = (value: number) =>
  new Intl.NumberFormat("en-IE", { style: "currency", currency: "EUR" }).format(value);

/** Shows the card's name in its place if the image is missing or can't be loaded. */
export function CardImage({ printId, name, size, side = "front", lazy = false }: {
  printId: string; name: string; size: "grid" | "large"; side?: "front" | "back"; lazy?: boolean;
}) {
  const source = imagePath(printId, side, size);
  const [failed, setFailed] = useState<string | null>(null);
  if (failed === source) return <span className="card-image missing" role="img" aria-label={name}>{name}</span>;
  return (
    <img
      className="card-image" src={source} alt={name} width={488} height={680}
      loading={lazy ? "lazy" : "eager"} onError={() => setFailed(source)}
    />
  );
}
