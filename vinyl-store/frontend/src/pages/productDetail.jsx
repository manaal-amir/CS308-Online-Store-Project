// Product detail page (VS-08/09/10): shows every product field and the stock quantity.
import CoverImage from "../components/records/coverImage.jsx";
import VinylSleeve from "../components/records/vinylSleeve.jsx";
import "../styles/vinylSleeve.css";
import { useEffect, useRef, useState } from "react";
import RetryButton from "../components/retryButton.jsx";
import NavBar from "../components/layout/navBar.jsx";
import Footer from "../components/layout/footer.jsx";
import { getProductById } from "../services/api.js";
import useCart from "../hooks/useCart.js";
import useWishlist from "../hooks/useWishlist.js";
import { getAuthSession } from "../utils/authSession.js";
import CartIcon from "../components/icons/cartIcon.jsx";
import CartToast from "../components/feedback/cartToast.jsx";
import RatingSection from "../components/reviews/ratingSection.jsx";
import CommentForm from "../components/reviews/commentForm.jsx";
import ApprovedComments from "../components/reviews/commentList.jsx";
import useCartToast from "../hooks/useCartToast.js";
import {
  displayValue,
  formatPrice,
  relationName,
  stockLabel,
} from "../utils/productFormat.js";
import "../styles/home.css";
import "../styles/catalog.css";
import "../styles/product.css";
import AverageRating from "../components/reviews/averageRating.jsx";
import { signInPath } from "../utils/returnTo.js";

export function ProductDetails({ product }) {
  const [cartError, setCartError] = useState("");
  const [isAdding, setIsAdding] = useState(false);
  const [quantity, setQuantity] = useState(1);
  const addInProgress = useRef(false);
  const {
    items: cart,
    add,
    loading: cartLoading,
    error: cartLoadError,
  } = useCart();
  const { notification, showCartToast, dismissCartToast } = useCartToast();

  const wishlist = useWishlist();

  const isSaved = wishlist.savedIds.includes(String(product.id));

  function handleToggleWishlist() {
    const session = getAuthSession();

    if (!session?.token || session.user?.id == null) {
      window.location.href = signInPath(`/product/${product.id}`);
      return;
    }

    if (wishlist.loading || wishlist.savingId !== null) {
      return;
    }

    wishlist.toggleWishlist(product.id);
  }

  const artist = relationName(product.artist);
  const genre = relationName(product.genre);
  const category = relationName(product.category);
  const stock = Number(product.quantity);
  const inStock = Number.isInteger(stock) && stock > 0;
  const cartQuantity = cart.find((item) => item.productId === Number(product.id))?.quantity || 0;
  const available = inStock ? Math.max(0, stock - cartQuantity) : 0;
  const selectedQuantity = available > 0 ? Math.min(quantity, available) : 1;

  // The API does not return a release year yet, so it only shows once it does.
  const specs = [
    ["Product ID", product.id],
    ["Model / edition", product.model],
    ["Serial number", product.serialNumber],
    ["Artist", artist],
    ["Label / distributor", product.distributor],
    ["Genre", genre],
    ["Category", category],
    ["Release year", product.releaseYear],
    ["Warranty", product.warrantyStatus],
  ];

  function handleAddToCart() {
    if (addInProgress.current) return;
    addInProgress.current = true;
    setIsAdding(true);
    const finishAdding = () => {
      addInProgress.current = false;
      setIsAdding(false);
    };
    try {
      const result = add(Number(product.id), selectedQuantity, stock);
      if (result && typeof result.then === "function") {
        result
          .then((cartItem) => {
            showCartToast(product.name, cartItem?.quantity);
            setCartError("");
          })
          .catch((error) => setCartError(error.message))
          .finally(finishAdding);
      } else {
        const cartItem = result.find(
          (entry) => String(entry.productId) === String(product.id),
        );
        showCartToast(product.name, cartItem?.quantity);
        setCartError("");
        finishAdding();
      }
    } catch (error) {
      setCartError(error.message);
      finishAdding();
    }
  }

  const cover = (
    <CoverImage src={product.imageUrl} alt={`${product.name} album cover`}>
      <span className="catalog-cover-placeholder is-vinyl">
        <span className="placeholder-record-disc" aria-hidden="true" />
        <span className="placeholder-record-initial" aria-hidden="true">
          {product.name.charAt(0)}
        </span>
        <span className="catalog-cover-title">{product.name}</span>
      </span>
    </CoverImage>
  );

  return (
    <article className="product-detail">
      <div className="product-cover">
        {category?.toLowerCase() === "vinyl" ? (
          <VinylSleeve imageUrl={product.imageUrl}>{cover}</VinylSleeve>
        ) : (
          cover
        )}
      </div>

      <div className="product-info">
        <p className="product-eyebrow">{genre || category || "Vinyl"}</p>
        <h1>{product.name}</h1>
        {artist && <p className="product-artist">{artist}</p>}
        <AverageRating
          averageRating={product.averageRating}
          ratingCount={product.ratingCount}
        />
        {(product.distributor || product.releaseYear) && (
          <p className="product-meta">
            {[product.distributor, product.releaseYear].filter(Boolean).join(" · ")}
          </p>
        )}

        {/* everything needed to buy sits together, before the wish list */}
        <div className="product-buy">
          <p className="product-price">{formatPrice(product.price)}</p>
          <p className={`product-stock${inStock ? "" : " is-out"}`} role="status">
            {stockLabel(product.quantity)}
          </p>

          <div className="product-purchase-actions">
            <div className="product-quantity-control" role="group" aria-label="Quantity">
              <button
                type="button"
                aria-label="Decrease quantity"
                disabled={available === 0 || selectedQuantity <= 1}
                onClick={() => setQuantity(Math.max(1, selectedQuantity - 1))}
              >
                −
              </button>
              <span aria-live="polite">{available === 0 ? 0 : selectedQuantity}</span>
              <button
                type="button"
                aria-label="Increase quantity"
                disabled={available === 0 || selectedQuantity >= available}
                onClick={() => setQuantity(Math.min(available, selectedQuantity + 1))}
              >
                +
              </button>
            </div>
            <button
              type="button"
              className="product-add-button"
              onClick={handleAddToCart}
              disabled={!inStock || available === 0 || isAdding || cartLoading}
            >
              {inStock && <CartIcon />}
              {!inStock
                ? "Out of Stock"
                : available === 0
                  ? "Stock Limit Reached"
                  : "Add to Cart"}
            </button>
          </div>
          {cartError && (
            <p className="product-feedback is-error" role="alert">{cartError}</p>
          )}
          {cartLoadError && (
            <p className="product-feedback is-error" role="alert">{cartLoadError}</p>
          )}
        </div>

        <button
          type="button"
          className={`product-wishlist-button${isSaved ? " is-saved" : ""}`}
          aria-label={
            isSaved
              ? `Remove ${product.name} from wishlist`
              : `Add ${product.name} to wishlist`
          }
          aria-pressed={isSaved}
          onClick={handleToggleWishlist}
          disabled={wishlist.loading || wishlist.savingId !== null}
        >
          <span aria-hidden="true">{isSaved ? "♥" : "♡"}</span>
          {isSaved ? "Saved to Wishlist" : "Add to Wishlist"}
        </button>

        {wishlist.error && (
          <p className="product-feedback is-error" role="alert">
            {wishlist.error}
          </p>
        )}

        <h2>Description</h2>
        <p className="product-description">{displayValue(product.description)}</p>

        <h2>Details</h2>
        <dl className="product-specs">
          {specs
            .filter(([label, value]) => label !== "Release year" || value)
            .map(([label, value]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{displayValue(value)}</dd>
              </div>
            ))}
        </dl>
      </div>
      <CartToast notification={notification} onDismiss={dismissCartToast} />
    </article>
  );
}

// When the customer opened this record from one of their orders, the back link returns
// to that order instead of the catalogue. Only a plain order number is accepted.
export function getFromOrder(search = window.location.search) {
  const value = new URLSearchParams(search).get("fromOrder") || "";
  return /^\d+$/.test(value) ? value : null;
}

export default function ProductDetail({ id }) {
  const [fromOrder] = useState(() => getFromOrder());
  const [product, setProduct] = useState(null);
  const [status, setStatus] = useState("loading");
  const [errorMessage, setErrorMessage] = useState("");
  const [reloadKey, setReloadKey] = useState(0);

  // A saved rating changes the average, so the headline rating follows it without a reload.
  function handleRated({ averageRating, ratingCount }) {
    setProduct((current) => (current ? { ...current, averageRating, ratingCount } : current));
  }

  useEffect(() => {
    const controller = new AbortController();

    getProductById(id, controller.signal)
      .then((found) => {
        setProduct(found);
        setStatus(found ? "ready" : "not-found");
      })
      .catch((error) => {
        if (error.name !== "AbortError") {
          setErrorMessage(error.message);
          setStatus("error");
        }
      });

    return () => controller.abort();
  }, [id, reloadKey]);

  function retry() {
    setStatus("loading");
    setReloadKey((key) => key + 1);
  }

  return (
    <div className="vinyl-site catalog-site atelier-storefront">
      <NavBar />
      <main className="product-page">
        {fromOrder ? (
          <a className="product-back" href={`/orders/${fromOrder}`}>← Back to order #{fromOrder}</a>
        ) : (
          <a className="product-back" href="/shop">← Back to all records</a>
        )}
        {status === "loading" && (
          <p className="catalog-state" role="status">Loading record…</p>
        )}
        {status === "not-found" && (
          <p className="catalog-state" role="alert">
            We couldn’t find that record. <a href="/shop">Browse all records</a>
          </p>
        )}
        {status === "error" && (
          <>
            <p className="catalog-state" role="alert">
              Could not load this record. {errorMessage}
            </p>
            <RetryButton onClick={retry} />
          </>
        )}
        {status === "ready" && (
          <>
            <ProductDetails product={product} />
            <RatingSection productId={product.id} onRated={handleRated} />
            <CommentForm productId={product.id} />
            <ApprovedComments productId={product.id} />
          </>
        )}
      </main>
      <Footer />
    </div>
  );
}
