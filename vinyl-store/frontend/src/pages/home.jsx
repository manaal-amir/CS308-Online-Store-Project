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
    <div className="vinyl-site">
      <NavBar />

      <main>
        <Hero />
        <FeaturedRecords products={records} status={status} onRetry={retry} />
        <ShopByGenre genres={genres} status={status} />
        <AboutPreview />
        <NewsLetter />
      </main>

      <Footer />
    </div>
  );
}
