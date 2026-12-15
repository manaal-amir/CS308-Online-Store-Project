
import { useEffect, useState } from "react";
import { getProducts } from "../services/api.js";
import { getAuthSession } from "../utils/authSession.js";
import "../styles/managerPrices.css";

const formatPrice = (price) =>
  new Intl.NumberFormat("tr-TR", {
    style: "currency",
    currency: "TRY",
  }).format(Number(price));

export default function ManagerPrices() {
  const [session] = useState(getAuthSession);
  const isSalesManager = session?.user?.role === "SALES_MANAGER";

  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(isSalesManager);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [editingId, setEditingId] = useState(null);
  const [draftPrice, setDraftPrice] = useState("");

  useEffect(() => {
    if (!isSalesManager) return;

    const controller = new AbortController();

    getProducts(controller.signal, "popularity")
      .then((items) => {
        if (!controller.signal.aborted) {
          setProducts(items);
        }
      })
      .catch((err) => {
        if (!controller.signal.aborted) {
          setError(err.message);
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      });

    return () => controller.abort();
  }, [isSalesManager]);

  if (!isSalesManager) {
    return (
      <p role="alert">
        Only sales managers can manage product prices.
      </p>
    );
  }

  const filteredProducts = products.filter((product) => {
    const term = search.toLowerCase().trim();
    const artist =
      typeof product.artist === "object"
        ? product.artist?.name
        : product.artist;

    return [product.name, product.model, artist]
      .some((value) =>
        String(value ?? "").toLowerCase().includes(term)
      );
  });

  const validPrice =
    /^\d+(\.\d{1,2})?$/.test(draftPrice) &&
    Number(draftPrice) >= 0.01 &&
    Number(draftPrice) <= 99999999.99;

  function startEditing(product) {
    setEditingId(product.id);
    setDraftPrice(String(product.price));
  }

  return (
    <section className="manager-prices">
      <header className="manager-prices-header">
        <div>
          <h1>Product Prices</h1>
          <p>
            View product prices and prepare price adjustments.
          </p>
        </div>
      </header>

      <p className="manager-prices-info" role="status">
        Price updates are awaiting the Sales Manager backend.
        Draft changes are not saved.
      </p>

      <label className="manager-prices-search">
        Search products
        <input
          type="search"
          placeholder="Search by product or artist..."
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
      </label>

      {loading && <p>Loading products...</p>}

      {error && (
        <p role="alert">Could not load products: {error}</p>
      )}

      {!loading && !error && (
        <div className="manager-prices-table-wrapper">
          <table className="manager-prices-table">
            <thead>
              <tr>
                <th scope="col">Product</th>
                <th scope="col">Current price</th>
                <th scope="col">Action</th>
              </tr>
            </thead>

            <tbody>
              {filteredProducts.map((product) => (
                <tr key={product.id}>
                  <td>
                    <strong>{product.name}</strong>
                    <small>{product.model}</small>
                  </td>

                  <td>{formatPrice(product.price)}</td>

                  <td>
                    {editingId === product.id ? (
                      <div className="manager-price-editor">
                        <label>
                          New price (TRY)
                          <input
                            aria-label={`New price for ${product.name}`}
                            type="text"
                            inputMode="decimal"
                            value={draftPrice}
                            onChange={(event) =>
                              setDraftPrice(event.target.value)
                            }
                          />
                        </label>

                        {!validPrice && (
                          <small role="alert">
                            Enter a price between 0.01 and
                            99,999,999.99 with at most
                            two decimal places.
                          </small>
                        )}

                        <button type="button" disabled>
                          Save price (backend pending)
                        </button>

                        <button
                          type="button"
                          onClick={() => setEditingId(null)}
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => startEditing(product)}
                        aria-label={`Edit price for ${product.name}`}
                      >
                        Edit price
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          {filteredProducts.length === 0 && (
            <p>No matching products found.</p>
          )}
        </div>
      )}
    </section>
  );
}
