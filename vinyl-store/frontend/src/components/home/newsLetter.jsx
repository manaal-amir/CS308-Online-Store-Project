// The newsletter service has no backend yet, so this section only announces it.
// Do not collect email addresses here until a subscription endpoint exists.
export default function NewsLetter() {
  return (
    <section
      className="newsletter-section"
      id="newsletter"
      aria-labelledby="newsletter-heading"
    >
      <div className="section-inner">
        <span className="newsletter-status">COMING SOON</span>
        <h2 id="newsletter-heading">Good music. Straight to your inbox.</h2>
        <p>Our newsletter will cover new releases, hidden gems, and stories about vinyl.</p>
      </div>
    </section>
  );
}
