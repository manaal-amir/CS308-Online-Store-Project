import { useEffect, useState } from "react";
import { getProducts } from "../services/api.js";
import { relationName } from "../utils/productFormat.js";
import rockImage from "../assets/genres/rock.png";
import jazzImage from "../assets/genres/jazz.png";
import popImage from "../assets/genres/pop.png";
import electronicImage from "../assets/genres/electronic.png";
import classicalImage from "../assets/genres/classical.png";
import hiphopImage from "../assets/genres/hiphop.png";

// Artwork is optional. Only genres represented in the public catalog get a tile.
const artwork = [
  { name: "Jazz", image: jazzImage, description: "For the late nights" },
  { name: "Rock", image: rockImage, description: "Loud & timeless" },
  { name: "Pop", image: popImage, description: "Find your new favorite" },
  { name: "Classical", image: classicalImage, description: "Timeless performances" },
  { name: "Hip-Hop/Rap", image: hiphopImage, description: "Beats that move you" },
  { name: "Electronic", image: electronicImage, description: "Into a different frequency" },
];

function genreTiles(products) {
  const genres = new Map();
  for (const product of products) {
    const name = relationName(product.genre)?.trim();
    if (!name) continue;
    const key = name.toLowerCase();
    if (genres.has(key)) continue;
    const art = artwork.find((item) => item.name.toLowerCase() === key);
    genres.set(key, {
      name,
      image: art?.image || product.imageUrl,
      description: art?.description || product.name,
    });
  }
  return [...genres.values()];
}

export default function useStorefrontCatalogue() {
  const [catalogue, setCatalogue] = useState({ records: [], genres: [], status: "loading" });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    getProducts(controller.signal, "popularity")
      .then((items) => {
        if (controller.signal.aborted) return;
        const records = items.filter((item) =>
          relationName(item.category)?.trim().toLowerCase() === "vinyl"
        ).slice(0, 4);
        setCatalogue({ records, genres: genreTiles(items), status: "ready" });
      })
      .catch(() => {
        if (!controller.signal.aborted) setCatalogue({ records: [], genres: [], status: "error" });
      });
    return () => controller.abort();
  }, [attempt]);

  function retry() {
    setCatalogue({ records: [], genres: [], status: "loading" });
    setAttempt((value) => value + 1);
  }

  return { ...catalogue, retry };
}
