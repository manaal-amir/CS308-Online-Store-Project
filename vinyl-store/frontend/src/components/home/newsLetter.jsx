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
        <span className="eyebrow">
          STAY IN THE GROOVE
        </span>

        <h2 id="newsletter-heading">Good music. Straight to your inbox.</h2>

        <p>
          New drops, hidden gems, and stories worth sharing. Our magazine
          newsletter is on its way.
        </p>

        <p className="newsletter-coming-soon">
          <span className="coming-soon-badge">COMING SOON</span>
          <span>Sign-ups will open here once the newsletter launches.</span>
        </p>
      </div>
    </section>
  );
}
