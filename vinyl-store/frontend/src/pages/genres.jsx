import NavBar from "../components/layout/navBar.jsx";
import Footer from "../components/layout/footer.jsx";
import useStorefrontCatalogue from "../hooks/useStorefrontCatalogue.js";
import CoverImage from "../components/records/coverImage.jsx";
import "../styles/home.css";
import "../styles/catalog.css";

export default function Genres() {
  const { genres, status, retry } = useStorefrontCatalogue();
  return (
    <div className="vinyl-site catalog-site atelier-storefront">
      <NavBar />
      <main className="genres-browse-page">
        <div className="genres-browse-heading">
          <p className="eyebrow">Follow your ears</p>
          <h1>Shop by Genre</h1>
          <p>Find the sounds you love, then discover something new.</p>
        </div>
        {status === "loading" && <p role="status">Loading genres&hellip;</p>}
        {status === "error" && (
          <p role="alert">Could not load genres. <button type="button" onClick={retry}>Retry</button></p>
        )}
        {status === "ready" && !genres.length && <p>No genres available yet.</p>}
        <div className="genres-browse-grid">
          {genres.map((genre) => (
            <a
              className="genres-browse-card"
              href={`/shop?genre=${encodeURIComponent(genre.name)}`}
              key={genre.name}
            >
              <CoverImage src={genre.image} alt="" loading="lazy" />
              <span className="genres-browse-copy">
                <span>{genre.name}</span>
                <small>{genre.description}</small>
              </span>
            </a>
          ))}
        </div>
        <a className="genres-all-records" href="/shop">Browse all records →</a>
      </main>
      <Footer />
    </div>
  );
}
