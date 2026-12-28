import { useEffect, useState } from "react";
import CoverImage from "../records/coverImage.jsx";

function genreCapacity() {
  return window.innerWidth <= 760 ? 4 : 5;
}

export default function ShopByGenre({ genres, status }) {
  const [visibleCount, setVisibleCount] = useState(genreCapacity);
  const [offset, setOffset] = useState(0);
  const start = Math.min(offset, Math.max(0, genres.length - visibleCount));

  useEffect(() => {
    function resize() {
      setVisibleCount(genreCapacity());
    }
    window.addEventListener("resize", resize);
    return () => window.removeEventListener("resize", resize);
  }, []);

  const visible = genres.slice(start, start + visibleCount);

  if (status === "error") return null;

  return (
    <section className="genres-section" id="genres">
      <div className="section-inner">
        <div className="genre-heading">
          <span className="eyebrow">FOLLOW YOUR EARS</span>
          {genres.length > visibleCount && (
            <div className="genre-arrows">
              {start > 0 && (
                <button type="button" aria-label="Previous genres" onClick={() => setOffset(start - 1)}>&larr;</button>
              )}
              {start + visibleCount < genres.length && (
                <button type="button" aria-label="Next genres" onClick={() => setOffset(start + 1)}>&rarr;</button>
              )}
            </div>
          )}
        </div>
        <h2>Find Your Sound</h2>
        {status === "loading" && <p role="status">Loading genres&hellip;</p>}
        {status === "ready" && !genres.length && <p>No genres available yet.</p>}
        <div className="genre-grid" aria-live="polite">
          {visible.map(({ name, image, description }) => (
            <a key={name} className="genre-tile" href={`/shop?genre=${encodeURIComponent(name)}`}>
              <CoverImage className="genre-image" src={image} alt="" loading="lazy" />
              <div className="genre-label">
                <h3>{name}</h3>
                <p>{description}</p>
              </div>
            </a>
          ))}
        </div>
      </div>
    </section>
  );
}
