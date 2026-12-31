
import { useEffect, useState } from "react";
import { getProducts } from "../services/api.js";
import { applyManagerDiscount } from "../services/managerDiscountsApi.js";
import { getAuthSession } from "../utils/authSession.js";
import RetryButton from "../components/retryButton.jsx";
import "../styles/managerDiscounts.css";

const formatPrice = (value) =>
  new Intl.NumberFormat("tr-TR", {
    style: "currency",
    currency: "TRY",
  }).format(Number(value));

function isValidRate(value) {
  return (
    /^\d+(\.\d{1,2})?$/.test(value) &&
    Number(value) >= 0.01 &&
    Number(value) <= 99
  );
}

// Match the backend's cents-based rounding.
function calculateDiscountPrice(originalPrice, rate) {
  const cents = Math.round(Number(originalPrice) * 100);
  const discountedCents = Math.round(
    (cents * (100 - rate)) / 100
  );

  return Math.max(discountedCents, 1) / 100;
}

export default function ManagerDiscounts() {
  const [session] = useState(getAuthSession);
  const isSalesManager =
    session?.user?.role === "SALES_MANAGER";

  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(isSalesManager);
  const [loadError, setLoadError] = useState("");

  const [search, setSearch] = useState("");
  const [selectedIds, setSelectedIds] = useState([]);
  const [rateInput, setRateInput] = useState("15");

  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [successMessage, setSuccessMessage] = useState("");
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    if (!isSalesManager) return;

    const controller = new AbortController();

    getProducts(controller.signal, "popularity")
      .then((data) => {
        if (!controller.signal.aborted) {
          if (!Array.isArray(data)) {
            throw new Error("Invalid catalogue response.");
          }
          setProducts(data);
        }
      })
      .catch((error) => {
        if (!controller.signal.aborted) {
          setLoadError(error.message);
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
    setLoadError("");
    setLoading(true);
    setReloadKey((key) => key + 1);
  }

  const validRate = isValidRate(rateInput);
  const rate = Number(rateInput);

  const filteredProducts = products.filter((product) => {
    const term = search.trim().toLowerCase();
    const artist =
      typeof product.artist === "object"
        ? product.artist?.name
        : product.artist;

    return [product.name, product.model, artist].some(
      (value) =>
        String(value ?? "").toLowerCase().includes(term)
    );
  });

  const selectedProducts = products.filter((product) =>
    selectedIds.includes(Number(product.id))
  );

  const allVisibleSelected =
    filteredProducts.length > 0 &&
    filteredProducts.every((product) =>
      selectedIds.includes(Number(product.id))
    );

  function toggleProduct(id) {
    if (saving) return;

    setSelectedIds((current) =>
      current.includes(id)
        ? current.filter((item) => item !== id)
        : [...current, id]
    );

    setSaveError("");
    setSuccessMessage("");
  }

  function toggleAllVisible() {
    if (saving) return;

    setSelectedIds((current) => {
      const updated = new Set(current);

      if (allVisibleSelected) {
        filteredProducts.forEach((product) =>
          updated.delete(Number(product.id))
        );
      } else {
        filteredProducts.forEach((product) =>
          updated.add(Number(product.id))
        );
      }

      return [...updated];
    });

    setSaveError("");
    setSuccessMessage("");
  }

  async function applyDiscount() {
    if (
      !isSalesManager ||
      !validRate ||
      selectedIds.length === 0 ||
      saving
    ) {
      return;
    }

    setSaving(true);
    setSaveError("");
    setSuccessMessage("");

    try {
      const result = await applyManagerDiscount(
        session.token,
        rate,
        selectedIds
      );

      const updates = new Map(
        result.products.map((product) => [
          Number(product.id),
          product,
        ])
      );

      setProducts((current) =>
        current.map((product) => {
          const updated = updates.get(Number(product.id));

          return updated
            ? {
                ...product,
                price: Number(updated.price),
                originalPrice: Number(updated.originalPrice),
              }
            : product;
        })
      );

      setSelectedIds([]);

      const emails = result.emails;
      const emailSummary = emails
        ? ` Wishlist emails sent: ${emails.sent}. Captured locally: ${emails.captured}. Failed: ${emails.failed}.`
        : "";
      setSuccessMessage(
        `${result.rate}% discount applied to ` +
        `${result.products.length} record(s) successfully.` + emailSummary
      );
    } catch (error) {
      setSaveError(
        error.message || "Could not apply the discount."
      );
    } finally {
      setSaving(false);
    }
  }

  if (!isSalesManager) {
    return (
      <p role="alert">
        Only sales managers can apply discounts.
      </p>
    );
  }

  return (
    <section className="manager-discounts">
      <header className="manager-discounts-header">
        <h1>Apply Discounts</h1>
        <p>
          Select records and apply a percentage discount
          to their original prices.
        </p>
      </header>

      <p className="manager-discounts-notice">
        Applying a new discount replaces an existing discount.
        Discounts do not stack. Customers may receive wishlist
        notifications when a selected product becomes cheaper.
      </p>

      {successMessage && (
        <p role="status" className="manager-discounts-success">
          {successMessage}
        </p>
      )}

      {saveError && (
        <p role="alert" className="manager-discounts-error">
          {saveError}
        </p>
      )}

      <div className="manager-discounts-controls">
        <label>
          Search records
          <input
            type="search"
            placeholder="Search by product or artist..."
            value={search}
            disabled={saving}
            onChange={(event) => setSearch(event.target.value)}
          />
        </label>

        <label>
          Discount percentage
          <input
            type="text"
            inputMode="decimal"
            placeholder="e.g. 15"
            value={rateInput}
            disabled={saving}
            onChange={(event) => {
              setRateInput(event.target.value);
              setSaveError("");
              setSuccessMessage("");
            }}
          />
        </label>
      </div>

      {!validRate && (
        <p role="alert" className="manager-discounts-error">
          Enter a discount from 0.01% to 99%,
          with at most two decimal places.
        </p>
      )}

      {loading && <p role="status">Loading records...</p>}

      {loadError && (
        <>
          <p role="alert">
            Could not load records: {loadError}
          </p>
          <RetryButton onClick={retry} />
        </>
      )}

      {!loading && !loadError && (
        <>
          <div className="manager-discounts-selection">
            <label>
              <input
                type="checkbox"
                aria-label="Select all matching records"
                checked={allVisibleSelected}
                disabled={
                  saving || filteredProducts.length === 0
                }
                onChange={toggleAllVisible}
              />
              Select all matching records
            </label>

            <strong>{selectedIds.length} selected</strong>
          </div>

          <div className="manager-discounts-table-wrapper">
            <table className="manager-discounts-table">
              <thead>
                <tr>
                  <th scope="col">Select</th>
                  <th scope="col">Record</th>
                  <th scope="col">Current price</th>
                  <th scope="col">Original price</th>
                </tr>
              </thead>

              <tbody>
                {filteredProducts.map((product) => {
                  const id = Number(product.id);
                  const hasDiscount =
                    product.originalPrice != null;

                  return (
                    <tr key={product.id}>
                      <td>
                        <input
                          type="checkbox"
                          aria-label={`Select ${product.name}`}
                          checked={selectedIds.includes(id)}
                          disabled={saving}
                          onChange={() => toggleProduct(id)}
                        />
                      </td>

                      <td>
                        <strong>{product.name}</strong>
                        <small>{product.model}</small>
                      </td>

                      <td>
                        {formatPrice(product.price)}
                      </td>

                      <td>
                        {hasDiscount
                          ? formatPrice(product.originalPrice)
                          : "No active discount"}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>

            {filteredProducts.length === 0 && (
              <p>No matching records found.</p>
            )}
          </div>
        </>
      )}

      {selectedProducts.length > 0 && validRate && (
        <div className="manager-discounts-preview">
          <h2>Discount Preview</h2>
          <p>
            Estimated new prices for {selectedProducts.length}
            {" "}selected record(s):
          </p>

          <ul>
            {selectedProducts.map((product) => {
              const basePrice =
                product.originalPrice ?? product.price;

              const newPrice = calculateDiscountPrice(
                basePrice,
                rate
              );

              return (
                <li key={product.id}>
                  <span>{product.name}</span>
                  <strong>
                    {formatPrice(basePrice)}
                    {" → "}
                    {formatPrice(newPrice)}
                  </strong>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      <button
        type="button"
        className="manager-discounts-submit"
        disabled={
          saving ||
          loading ||
          Boolean(loadError) ||
          !validRate ||
          selectedIds.length === 0
        }
        onClick={applyDiscount}
      >
        {saving
          ? "Applying discount..."
          : `Apply discount to ${selectedIds.length} record(s)`}
      </button>
    </section>
  );
}
