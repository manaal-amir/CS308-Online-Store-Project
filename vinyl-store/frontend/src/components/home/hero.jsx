import heroImage from "../../assets/hero/atelier-hero.webp";

export default function Hero() {
  return (
    <section className="vinyl-hero" aria-labelledby="vinyl-hero-title">
      <img className="vinyl-hero-image" src={heroImage} alt="" />
      <div className="hero-content">
        <p className="hero-tagline">THE JOY OF ANALOG</p>
        <h1 id="vinyl-hero-title">Discover music<br /><em>on vinyl.</em></h1>
        <p className="hero-description">
          Carefully selected records, enduring classics, and a little more soul in every spin.
        </p>
        <div className="atelier-hero-actions">
          <a className="vinyl-button" href="/shop">
            Shop the collection <span aria-hidden="true">↗</span>
          </a>
          <a className="atelier-button-outline" href="/genres">
            Explore genres <span aria-hidden="true">↗</span>
          </a>
        </div>
      </div>
    </section>
  );
}
