
import { useEffect, useState } from "react";
import { getProducts } from "../services/api.js";
import { updateManagerProductPrice } from "../services/managerPricesApi.js";
import { getAuthSession } from "../utils/authSession.js";
import RetryButton from "../components/retryButton.jsx";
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
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [saveMessage, setSaveMessage] = useState("");
  const [reloadKey, setReloadKey] = useState(0);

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
  }, [isSalesManager, reloadKey]);

  function retry() {
    setError("");
    setLoading(true);
    setReloadKey((key) => key + 1);
  }

  const validPrice =
    /^\d+(\.\d{1,2})?$/.test(draftPrice) &&
    Number(draftPrice) >= 0.01 &&
    Number(draftPrice) <= 99999999.99;

  function startEditing(product) {
    if (saving) return;

    setEditingId(product.id);
    setDraftPrice(String(product.price));
    setSaveError("");
    setSaveMessage("");
  }

  function cancelEditing() {
    if (saving) return;

    setEditingId(null);
    setDraftPrice("");
    setSaveError("");
  }

  async function savePrice(product) {
    if (!validPrice || saving || editingId !== product.id) {
      return;
    }

    setSaving(true);
    setSaveError("");
    setSaveMessage("");

    try {
      const result = await updateManagerProductPrice(
        session.token,
        product.id,
        Number(draftPrice)
      );

      setProducts((currentProducts) =>
        currentProducts.map((item) =>
          item.id === product.id
            ? {
                ...item,
                price: Number(result.price),
                originalPrice: null,
              }
            : item
        )
      );

      setEditingId(null);
      setDraftPrice("");

      setSaveMessage(
        result.discountRemoved
          ? "Price updated successfully. The existing discount was removed."
          : "Price updated successfully."
      );
    } catch (err) {
      setSaveError(err.message || "Could not save the new price.");
    } finally {
      setSaving(false);
    }
  }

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

    return [product.name, product.model, artist].some(
      (value) =>
        String(value ?? "")
          .toLowerCase()
          .includes(term)
    );
  });

  return (
    <section className="manager-prices">
      <header className="manager-prices-header">
        <div>
          <h1>Product Prices</h1>
          <p>
            View and update record prices.
          </p>
        </div>
      </header>

      {saveMessage && (
        <p role="status" className="manager-prices-info">
          {saveMessage}
        </p>
      )}

      {saveError && (
        <p role="alert" className="manager-prices-info">
          {saveError}
        </p>
      )}

      <label className="manager-prices-search">
        Search products
        <input
          type="search"
          placeholder="Search by product or artist..."
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
      </label>

      {loading && <p role="status">Loading products...</p>}

      {error && (
        <>
          <p role="alert">
            Could not load products: {error}
          </p>
          <RetryButton onClick={retry} />
        </>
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
                            disabled={saving}
                            onChange={(event) =>
                              setDraftPrice(event.target.value)
                            }
                          />
                        </label>

                        {product.originalPrice != null && (
                          <small>
                            Setting a new price removes the
                            existing discount.
                          </small>
                        )}

                        {!validPrice && (
                          <small role="alert">
                            Enter a price between 0.01 and
                            99,999,999.99 with at most
                            two decimal places.
                          </small>
                        )}

                        <button
                          type="button"
                          disabled={!validPrice || saving}
                          onClick={() => savePrice(product)}
                        >
                          {saving ? "Saving..." : "Save price"}
                        </button>

                        <button
                          type="button"
                          disabled={saving}
                          onClick={cancelEditing}
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        disabled={saving}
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
