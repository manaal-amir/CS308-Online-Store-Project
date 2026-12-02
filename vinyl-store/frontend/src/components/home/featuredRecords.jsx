import { useEffect, useState } from "react";
import { getProducts } from "../../services/api.js";
import RecordCard from "../records/recordCard.jsx";

export default function FeaturedRecords() {
  const [products, setProducts] = useState([]);
  const [status, setStatus] = useState("loading");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();

    setStatus("loading");
    getProducts(controller.signal)
      .then((items) => {
        if (controller.signal.aborted) return;
        const vinylRecords = items.filter((product) => {
          const category =
            typeof product.category === "object"
              ? product.category?.name
              : product.category;

          return typeof category === "string" &&
            category.trim().toLowerCase() === "vinyl";
        });

        setProducts(vinylRecords.slice(0, 4));
        setStatus("ready");
      })
      .catch((error) => {
        if (!controller.signal.aborted && error.name !== "AbortError") {
          setStatus("error");
        }
      });

    return () => controller.abort();
  }, [attempt]);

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
            <button type="button" className="clear-filters" onClick={() => setAttempt(attempt + 1)}>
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
