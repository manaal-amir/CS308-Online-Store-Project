import { useEffect } from "react";
import useStorefrontCatalogue from "../hooks/useStorefrontCatalogue.js";
import NavBar from "../components/layout/navBar.jsx";
import Footer from "../components/layout/footer.jsx";
import Hero from "../components/home/hero.jsx";
import FeaturedRecords from "../components/home/featuredRecords.jsx";
import ShopByGenre from "../components/home/shopByGenre.jsx";
import AboutPreview from "../components/home/aboutPreview.jsx";
import NewsLetter from "../components/home/newsLetter.jsx";

import "../styles/home.css";

export default function Home() {
  const { records, genres, status, retry } = useStorefrontCatalogue();

  useEffect(() => {
    function scrollToSection() {
      const { hash } = window.location;
      if (hash === "#about" || hash === "#newsletter") {
        document.getElementById(hash.slice(1))?.scrollIntoView();
      }
    }

    scrollToSection();
    window.addEventListener("hashchange", scrollToSection);
    return () => window.removeEventListener("hashchange", scrollToSection);
  }, []);

  return (
    <div className="vinyl-site atelier-storefront">
      <NavBar />

      <main>
        <Hero />
        <section className="atelier-benefits section-inner" aria-label="The vinyl experience">
          <div><span aria-hidden="true">✦</span><strong>A little more analog</strong><small>Enjoy the music, start to finish</small></div>
          <div><span aria-hidden="true">♫</span><strong>Records to revisit</strong><small>Old favorites and new discoveries</small></div>
          <div><span aria-hidden="true">◎</span><strong>For the collectors</strong><small>The artwork, the ritual, the sound</small></div>
          <div><span aria-hidden="true">↗</span><strong>Find your next listen</strong><small>Every collection starts somewhere</small></div>
        </section>
        <section className="atelier-genre-ribbon section-inner" aria-label="Browse by genre">
          <h2>Browse by genre</h2>
          <div className="atelier-genre-pills">
            {genres.slice(0, 6).map(({ name }) => (
              <a key={name} className="atelier-genre-chip" href={`/shop?genre=${encodeURIComponent(name)}`}>{name}</a>
            ))}
            <a className="atelier-all-genres" href="/genres">Explore all ↗</a>
          </div>
        </section>
        <FeaturedRecords products={records} status={status} onRetry={retry} />
        <ShopByGenre genres={genres} status={status} />
        <AboutPreview />
        <NewsLetter />
      </main>

      <Footer />
    </div>
  );
}
