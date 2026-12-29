
import CoverImage from "../components/records/coverImage.jsx";
import { useEffect, useRef, useState } from "react";
import NavBar from "../components/layout/navBar.jsx";
import Footer from "../components/layout/footer.jsx";
import { getProducts } from "../services/api.js";
import useCart from "../hooks/useCart.js";
import { getCheckoutDestination } from "../utils/checkoutNavigation.js";
import { formatPrice } from "../utils/productFormat.js";

import "../styles/home.css";
import "../styles/cart.css";
import "../styles/catalog.css";

function availableStock(item) {
    const stock = Number(item.quantity);
    return Number.isInteger(stock) && stock > 0 ? stock : 0;
}

export default function Cart() {
    const {
        items: cart,
        loading: cartLoading,
        error: cartError,
        isAuthenticated,
        update,
        remove,
        refresh,
    } = useCart();
    const [products, setProducts] = useState([]);
    const [productError, setProductError] = useState("");
    const [productsLoading, setProductsLoading] = useState(!isAuthenticated);
    const [productsUnavailable, setProductsUnavailable] = useState(false);
    const [productLoadAttempt, setProductLoadAttempt] = useState(0);
    const [adjustedStock, setAdjustedStock] = useState({});
    const stockAdjustments = useRef(new Map());

    //a guest's retry loads the records again, the loading state is reset while rendering as react suggests
    const productsKey = isAuthenticated ? "signed-in" : `guest:${productLoadAttempt}`;
    const [productsShownFor, setProductsShownFor] = useState(productsKey);
    if (productsShownFor !== productsKey) {
        setProductsShownFor(productsKey);
        if (!isAuthenticated) {
            setProductsLoading(true);
            setProductsUnavailable(false);
        }
    }

    useEffect(() => {
        if (isAuthenticated) {
            const checkStock = () => refresh(false).catch(() => {});
            window.addEventListener("focus", checkStock);
            const timer = window.setInterval(checkStock, 30000);
            return () => {
                window.removeEventListener("focus", checkStock);
                window.clearInterval(timer);
            };
        }

        const controller = new AbortController();
        let checkingStock = false;

        async function loadProducts() {
            if (checkingStock) return;
            checkingStock = true;
            try {
                const items = await getProducts(controller.signal);
                if (!controller.signal.aborted) {
                    setProducts(items);
                    setProductsUnavailable(false);
                }
            } catch (err) {
                if (!controller.signal.aborted && err.name !== "AbortError") {
                    setProductsUnavailable(true);
                }
            } finally {
                checkingStock = false;
                if (!controller.signal.aborted) {
                    setProductsLoading(false);
                }
            }
        }

        loadProducts();
        window.addEventListener("focus", loadProducts);
        const timer = window.setInterval(loadProducts, 30000);
        return () => {
            controller.abort();
            window.removeEventListener("focus", loadProducts);
            window.clearInterval(timer);
        };
    }, [isAuthenticated, productLoadAttempt, refresh]);

    const cartItems = isAuthenticated
        ? cart.map((item) => ({
            ...item,
            id: item.productId,
            cartQuantity: item.quantity,
            quantity: item.stock,
        }))
        : cart.map((item) => {
            const product = products.find((p) => Number(p.id) === item.productId);

            return product
                ? { ...product, cartQuantity: item.quantity }
                : null;
        }).filter(Boolean);

    const missingItems = isAuthenticated ? [] : cart.filter(
        (item) => !products.some((product) => Number(product.id) === item.productId),
    );

    const subtotal = cartItems.reduce(
        (sum, item) => sum + Number(item.price) * item.cartQuantity,
        0
    );
    const itemCount = cartItems.reduce((sum, item) => sum + item.cartQuantity, 0);

    // Stock can drop after an item was added (another customer bought it, or a
    // product manager lowered it). Those lines would fail at checkout, so flag them.
    const overStockItems = cartItems.filter(
        (item) => item.cartQuantity > availableStock(item),
    );

    useEffect(() => {
        if (cartLoading || (!isAuthenticated && (productsLoading || productsUnavailable))) return;

        for (const id of stockAdjustments.current.keys()) {
            if (!overStockItems.some((item) => item.id === id)) {
                stockAdjustments.current.delete(id);
            }
        }

        for (const item of overStockItems) {
            const stock = availableStock(item);
            const attempt = `${item.cartQuantity}:${stock}`;
            if (!stock || stockAdjustments.current.get(item.id) === attempt) continue;

            stockAdjustments.current.set(item.id, attempt);
            Promise.resolve()
                .then(() => update(item.id, stock, stock))
                .then(() => {
                    setAdjustedStock((previous) => ({ ...previous, [item.id]: stock }));
                    setProductError("");
                })
                .catch((error) => setProductError(error.message));
        }
    }, [cartLoading, isAuthenticated, overStockItems, productsLoading, productsUnavailable, update]);

    async function changeQuantity(product, quantity) {
        try {
            await update(product.id, quantity, Number(product.quantity));
            setProductError("");
        } catch (err) {
            setProductError(err.message);
        }
    }

    async function removeItem(productId) {
        try {
            await remove(Number(productId));
            setProductError("");
        } catch (err) {
            setProductError(err.message);
        }
    }

    //guests go to sign-in first and come back to checkout afterwards
    function handleCheckout() {
        window.location.assign(getCheckoutDestination());
    }

    const error = cartError || productError;
    const loading = cartLoading || (!isAuthenticated && productsLoading);

    return (
        <div className="vinyl-site atelier-storefront">
            <NavBar />

            <main className="cart-page">
                <h1>Your Shopping Cart</h1>

                {error && <p role="alert">{error}</p>}
                {isAuthenticated && cartError && !loading && (
                    <button className="cart-retry" type="button" onClick={() => refresh().catch(() => {})}>
                        Retry
                    </button>
                )}

                {!isAuthenticated && productsUnavailable ? (
                    <>
                        <p role="alert">Could not load cart products. Please try again.</p>
                        <button className="cart-retry" type="button" onClick={() => setProductLoadAttempt(productLoadAttempt + 1)}>
                            Retry
                        </button>
                    </>
                ) : loading ? (
                    <p>Loading cart...</p>
                ) : cart.length === 0 ? (
                    error ? null : (
                        <div className="cart-empty">
                            <p>Your cart is currently empty.</p>
                            <a href="/shop">Continue Shopping</a>
                        </div>
                    )
                ) : (
                    <div className="cart-layout">
                        <div className="cart-items">

{missingItems.map((item) => (
  <article key={item.productId} className="cart-item">
    <div className="cart-item-info">
      <h2>Product unavailable</h2>
      <p>Product ID: {item.productId}</p>
      <p>This product could not be found in the current catalog.</p>
      <p>Saved quantity: {item.quantity}</p>

      <div className="cart-controls">
        <button
          type="button"
          onClick={() => removeItem(item.productId)}
        >
          Remove unavailable item
        </button>
      </div>
    </div>
  </article>
))}

                            {cartItems.map((item) => (
                                <article key={item.id} className="cart-item">
                                    <div className="cart-artwork">
                                        <CoverImage
                                          src={item.imageUrl}
                                          alt={item.name}
                                        >
                                            <span className="catalog-cover-placeholder is-vinyl" aria-hidden="true">
                                                <span className="placeholder-record-disc" />
                                                <span className="placeholder-record-initial">{item.name.charAt(0)}</span>
                                          </span>
                                        </CoverImage>
                                    </div>

                                    <div className="cart-item-info">
                                        <h2>{item.name}</h2>
                                        <p>{item.artist?.name || item.artist || "Various Artists"}</p>
                                        <p className="cart-item-price">
                                            <span>{formatPrice(item.price)}</span> each
                                        </p>

                                        <div className="cart-controls">
                                            <button
                                                type="button"
                                                aria-label={`Decrease quantity of ${item.name}`}
                                                disabled={availableStock(item) === 0}
                                                onClick={() =>
                                                    changeQuantity(item, Math.min(item.cartQuantity - 1, availableStock(item)))
                                                }
                                            >
                                                −
                                            </button>

                                            <span>{item.cartQuantity}</span>

                                            <button
                                                type="button"
                                                aria-label={`Increase quantity of ${item.name}`}
                                                disabled={item.cartQuantity >= Number(item.quantity)}
                                                onClick={() =>
                                                    changeQuantity(item, item.cartQuantity + 1)
                                                }
                                            >
                                                +
                                            </button>

                                            <button
                                                type="button"
                                                className="cart-remove"
                                                onClick={() => removeItem(item.id)}
                                            >
                                                Remove
                                            </button>
                                        </div>
                                        {item.cartQuantity > availableStock(item) && (
                                            <p className="cart-checkout-warning" role="alert">
                                                {availableStock(item) === 0
                                                    ? "This record is now out of stock. Remove it to continue."
                                                    : `Only ${availableStock(item)} left in stock. Your cart quantity needs to be reduced.`}
                                            </p>
                                        )}
                                        {item.cartQuantity === availableStock(item) &&
                                            adjustedStock[item.id] === item.cartQuantity && (
                                                <p className="cart-checkout-warning" role="status">
                                                    Only {item.cartQuantity} left in stock. We adjusted your cart quantity.
                                                </p>
                                            )}
                                    </div>

                                    {/*what this line costs, worked out in kuruş so decimals don't drift*/}
                                    <p className="cart-line-total">
                                        {formatPrice((Math.round(Number(item.price) * 100) * item.cartQuantity) / 100)}
                                    </p>
                                </article>
                            ))}
                        </div>

                        <aside className="cart-summary">
                            <h2>Order Summary</h2>
                            <div className="cart-summary-row">
                                <span>Items</span>
                                <span>{itemCount}</span>
                            </div>
                            <div className="cart-summary-total">
                                <span>Subtotal</span>
                                <strong>{formatPrice(subtotal)}</strong>
                            </div>
                            <button
                                type="button"
                                className="cart-checkout-button"
                                onClick={handleCheckout}
                                disabled={
                                    cartItems.length === 0 ||
                                    missingItems.length > 0 ||
                                    overStockItems.length > 0
                                }
                            >
                                Proceed to Checkout
                            </button>
                            <a className="cart-continue" href="/shop">Continue shopping</a>
                            {missingItems.length > 0 && (
                                <p className="cart-checkout-warning">
                                    Remove unavailable products before checking out.
                                </p>
                            )}
                            {overStockItems.length > 0 && (
                                <p className="cart-checkout-warning">
                                    Checkout is available once all quantities match current stock.
                                </p>
                            )}
                        </aside>
                    </div>
                )}
            </main>

            <Footer />
        </div>
    );
}
