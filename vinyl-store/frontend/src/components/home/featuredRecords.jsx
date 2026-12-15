import RecordCard from "../records/recordCard.jsx";

export default function FeaturedRecords({ products, status, onRetry }) {
  return (
    <section className="featured-section" id="featured">
      <div className="section-inner">
        <span className="eyebrow">
          CURATED FOR YOUR TURNTABLE
        </span>

        <h2>On Repeat</h2>

        <p className="section-subtitle">
          Some records never leave the rotation.
        </p>

        {status === "loading" && (
          <p className="catalog-message">
            Loading records…
          </p>
        )}

        {status === "error" && (
          <>
            <p role="alert">Could not load featured records. Please try again.</p>
            <button type="button" className="clear-filters" onClick={onRetry}>
              Retry
            </button>
          </>
        )}

        {status === "ready" && (
          <>
            {products.length > 0 ? (
              <div className="record-grid">
                {products.map((product) => (
                  <RecordCard
                    key={product.id}
                    product={product}
                  />
                ))}
              </div>
            ) : (
              <p className="catalog-message">
                No vinyl records available yet.
              </p>
            )}
          </>
        )}
      </div>
    </section>
  );
}
