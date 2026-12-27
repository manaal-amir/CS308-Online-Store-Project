import NavBar from "../components/layout/navBar.jsx";
import Footer from "../components/layout/footer.jsx";
import storyImage from "../assets/about/our-story.png";
import approachImage from "../assets/about/our-storey-2.png";
import "../styles/home.css";

export default function About() {
  return (
    <div className="vinyl-site atelier-storefront">
      <NavBar />
      <main className="story-page">
        <header className="section-inner story-intro">
          <p className="eyebrow">THE STORY BEHIND THE SOUND</p>
          <h1 className="story-title">An album at a time.</h1>
          <p>
            There’s something satisfying about picking a record, putting it on,
            and listening to a whole side before deciding what to play next.
            VINYL is a shop built around that simple pleasure.
          </p>
        </header>

        <section className="story-section">
          <div className="section-inner about-grid">
            <div className="story-copy">
              <span className="eyebrow">OUR STORY</span>
              <h2>Why we started VINYL</h2>
              <p>
                We wanted an online shop that felt as easy to browse as a shelf
                of records. You might come looking for a particular pressing
                and leave with an album you hadn’t heard of.
              </p>
              <p>
                The artwork, liner notes, and track order are all part of what
                makes an album worth owning. We wanted to make those albums
                easier to find.
              </p>
            </div>
            <img
              className="story-photo"
              src={storyImage}
              alt="A turntable needle resting on a vinyl record"
              width={1800}
              height={1200}
            />
          </div>
        </section>

        <section className="story-section">
          <div className="section-inner about-grid">
            <img
              className="story-photo"
              src={approachImage}
              alt=""
              width={3200}
              height={2133}
              loading="lazy"
            />
            <div className="story-copy">
              <span className="eyebrow">OUR APPROACH</span>
              <h2>A collection takes shape over time</h2>
              <p>
                A first record and a long-sought pressing can be equally good
                finds. We make room for both, with familiar albums and plenty
                to explore across genres.
              </p>
              <p>
                Start with an artist you know, follow a genre you’re curious
                about, or see what’s recently arrived.
              </p>
            </div>
          </div>
        </section>

        <section className="story-values story-section">
          <div className="section-inner">
            <h2>What matters to us</h2>
            <div className="story-values-grid">
              <div>
                <h3>Albums worth revisiting</h3>
                <p>The ones you come back to and hear a little differently each time.</p>
              </div>
              <div>
                <h3>Room to explore</h3>
                <p>A shop you can browse by genre, search by artist, or get happily sidetracked in.</p>
              </div>
              <div>
                <h3>A place to start</h3>
                <p>Whether you’re buying your first record or filling a gap on the shelf.</p>
              </div>
            </div>
          </div>
        </section>

        <section className="section-inner story-closing">
          <h2>What’s on next?</h2>
          <a href="/shop" className="text-link">
            BROWSE THE RECORDS <span aria-hidden="true">→</span>
          </a>
        </section>
      </main>
      <Footer />
    </div>
  );
}
