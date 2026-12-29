import { useEffect, useState } from "react";
import RetryButton from "../components/retryButton.jsx";
import NavBar from "../components/layout/navBar.jsx";
import Footer from "../components/layout/footer.jsx";
import { notifyAuthenticatedCartChanged } from "../hooks/useCart.js";
import { validateCheckout } from "../utils/checkoutValidation.js";
import { createOrder } from "../services/api.js";
import { getAuthSession, expireAuthSession } from "../utils/authSession.js";
import { getAuthenticatedCart } from "../services/cartApi.js";
import { getUserProfile } from "../services/userProfileApi.js";
import { formatPrice } from "../utils/productFormat.js";
import "../styles/home.css";
import "../styles/checkout.css";

export default function Checkout() {
    const [form, setForm] = useState({

        address: "",
        cardHolder: "",
        cardNumber: "",
        expiryMonth: "",
        expiryYear: "",
        cvv: "",
    });

    const [errors, setErrors] = useState({});
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [orderResult, setOrderResult] = useState(null);
    //the session is read once when the page opens, a staff account can't check out,
    //so for them nothing loads and the message is there from the first render
    const [session] = useState(getAuthSession);
    const notCustomer = Boolean(session?.token) && session.user?.role !== "CUSTOMER";
    const [cart, setCart] = useState(null);
    const [cartLoading, setCartLoading] = useState(!notCustomer);
    const [cartError, setCartError] = useState(
        notCustomer ? "Only customer accounts can check out." : ""
    );
    const [stockConflict, setStockConflict] = useState("");
    const [addressLoading, setAddressLoading] = useState(!notCustomer);
    const [addressLoadError, setAddressLoadError] = useState(false);
    const [cartLoadFailed, setCartLoadFailed] = useState(false);
    const [reloadKey, setReloadKey] = useState(0);

    useEffect(() => {

        function redirectToSignIn() {
            window.location.replace("/sign-in?returnTo=%2Fcheckout");
        }

        // Guests must sign in before opening checkout.
        if (!session?.token) {
            redirectToSignIn();
            return;
        }

        if (session.user?.role !== "CUSTOMER") return;

        const controller = new AbortController();

        getUserProfile(session.token, controller.signal)
            .then((profile) => {
                if (!controller.signal.aborted) {
                    setForm((previous) => ({
                        ...previous,
                        // keep what was typed if this runs again after Retry
                        address: previous.address || profile.homeAddress?.trim() || "",
                    }));
                }
            })
            .catch(() => {
                if (!controller.signal.aborted) setAddressLoadError(true);
            })
            .finally(() => {
                if (!controller.signal.aborted) setAddressLoading(false);
            });

        getAuthenticatedCart(session.token, controller.signal)
            .then((data) => {
                if (!Array.isArray(data?.items)) {
                    throw new Error("Invalid cart response.");
                }

                setCart(data);
                setCartError("");
            })
            .catch((error) => {
                if (controller.signal.aborted || error.name === "AbortError") {
                    return;
                }

                // An expired or invalid token receives HTTP 401.
                if (error.status === 401) {
                    if (expireAuthSession(session.token)) redirectToSignIn();
                    return;
                }

                setCartError(
                    error.message || "Could not load your cart."
                );
                setCartLoadFailed(true);
            })
            .finally(() => {
                if (!controller.signal.aborted) {
                    setCartLoading(false);
                }
            });

        return () => controller.abort();
    }, [reloadKey, session]);

    function retryCart() {
        setCartError("");
        setCartLoadFailed(false);
        setCartLoading(true);
        setReloadKey((key) => key + 1);
    }


    function handleChange(event) {
        const { name, value } = event.target;
        const next = { ...form, [name]: value };
        setForm(next);
        if (Object.keys(errors).length) {
            setErrors(validateCheckout(next));
        }
    }


    async function handleSubmit(event) {
        event.preventDefault();

        if (
            isSubmitting ||
            orderResult ||
            addressLoading ||
            cartLoading ||
            cartError ||
            stockConflict ||
            !cart?.items?.length
        ) return;
        const validationErrors = validateCheckout(form);
        setErrors(validationErrors);

        if (Object.keys(validationErrors).length > 0) {
            const first = Array.from(event.currentTarget.elements).find(field => validationErrors[field.name]);
            first?.focus();
            return;
        }

        const session = getAuthSession();

        if (!session?.token) {
            setErrors({
                submit: "Please sign in before placing your order.",
            });
            return;
        }

        const orderData = {
            cardHolder: form.cardHolder.trim(),
            cardNumber: form.cardNumber.replace(/\s/g, ""),
            expiryMonth: Number(form.expiryMonth),
            expiryYear: Number(form.expiryYear),
            cvv: form.cvv.trim(),
            deliveryAddress: form.address.trim(),
        };

        setIsSubmitting(true);

        try {
            const order = await createOrder(orderData, session.token);

            setOrderResult(order);
            setErrors({});
            //the server emptied the cart, so refresh the navbar count
            notifyAuthenticatedCartChanged();

            //the invoice page loads the invoice from the API by order id
            window.location.assign(`/invoice/${order.id}`);

            // Clear sensitive card details after successful checkout.
            setForm((previous) => ({
                ...previous,
                cardNumber: "",
                cvv: "",
            }));
        } catch (error) {
            if (error.status === 401) {
                if (expireAuthSession(session.token)) window.location.replace("/sign-in?returnTo=%2Fcheckout");
                return;
            }

            if (error.status === 409) {
                setStockConflict(error.message);
                setForm((previous) => ({ ...previous, cardNumber: "", cvv: "" }));
                try {
                    const currentCart = await getAuthenticatedCart(session.token);
                    const soldOut = currentCart.items.filter((item) => item.stock === 0);
                    if (soldOut.length) {
                        setStockConflict(
                            `Out of stock: ${soldOut.map((item) => item.name).join(", ")}`
                        );
                    }
                } catch {
                    // Keep the original checkout error if the cart cannot be refreshed.
                }
                return;
            }

            setErrors({
                submit: error.message || "Checkout failed. Please try again.",
            });
        } finally {
            setIsSubmitting(false);
        }
    }

    return (
        <div className="vinyl-site checkout-site atelier-storefront">
            <NavBar />
            <main className="checkout-page">
                <div className="checkout-container">
                    <div className="checkout-heading">
                        <p className="checkout-eyebrow">YOUR ORDER</p>
                        <h1>Checkout</h1>
                        <a href="/cart">← Back to cart</a>
                    </div>

                    <form className="checkout-layout" noValidate onSubmit={handleSubmit}>
                        <div className="checkout-form-section">
                            <section className="checkout-card">
                                <h2>Delivery Information</h2>
                                <p id="address-hint">Include your street, building and apartment number, city and postal code. Changes here apply only to this order.</p>

                                <div className="checkout-field">
                                    <label htmlFor="address">
                                        Delivery Address
                                    </label>
                                    <textarea
                                        id="address"
                                        aria-invalid={Boolean(errors.address)}
                                        aria-describedby={errors.address ? "address-error address-hint" : "address-hint"}
                                        name="address"
                                        value={form.address}
                                        onChange={handleChange}
                                        placeholder="Street address, city, postal code"
                                        rows={3}
                                        autoComplete="street-address"
                                        maxLength={300}
                                        disabled={addressLoading}
                                        required
                                    />
                                    {addressLoading && <p role="status">Loading your saved address…</p>}
                                    {addressLoadError && <p role="status">Could not load your saved address. Enter it to continue.</p>}
                                    {errors.address && (
                                        <span id="address-error" className="checkout-error" role="alert">{errors.address}</span>
                                    )}
                                </div>
                            </section>

                            <section className="checkout-card">
                                <h2>Payment Information</h2>
                                <p>Enter your payment details below.</p>

                                <div className="checkout-field">
                                    <label htmlFor="cardHolder">Cardholder Name</label>
                                    <input
                                        id="cardHolder"
                                        aria-invalid={Boolean(errors.cardHolder)}
                                        aria-describedby={errors.cardHolder ? "cardHolder-error" : undefined}
                                        name="cardHolder"
                                        value={form.cardHolder}
                                        onChange={handleChange}
                                        autoComplete="cc-name"
                                        maxLength={100}
                                        placeholder="Name on card"
                                        required
                                    />
                                    {errors.cardHolder && (
                                        <span id="cardHolder-error" className="checkout-error" role="alert">
                                            {errors.cardHolder}
                                        </span>
                                    )}
                                </div>

                                <div className="checkout-field">
                                    <label htmlFor="cardNumber">Card Number</label>
                                    <input
                                        id="cardNumber"
                                        aria-invalid={Boolean(errors.cardNumber)}
                                        aria-describedby={errors.cardNumber ? "cardNumber-error" : undefined}
                                        name="cardNumber"
                                        value={form.cardNumber}
                                        onChange={handleChange}
                                        inputMode="numeric"
                                        autoComplete="cc-number"
                                        placeholder="1234 5678 9012 3456"
                                        maxLength={19}
                                        required
                                    />
                                    {errors.cardNumber && (
                                        <span id="cardNumber-error" className="checkout-error" role="alert">
                                            {errors.cardNumber}
                                        </span>
                                    )}
                                </div>

                                <div className="checkout-field-row">
                                    <div className="checkout-field">
                                        <label htmlFor="expiryMonth">Month</label>
                                        <input
                                            id="expiryMonth"
                                            aria-invalid={Boolean(errors.expiryMonth)}
                                            aria-describedby={errors.expiryMonth ? "expiryMonth-error" : undefined}
                                            name="expiryMonth"
                                            value={form.expiryMonth}
                                            onChange={handleChange}
                                            placeholder="MM"
                                            inputMode="numeric"
                                            maxLength={2}
                                            required
                                        />
                                        {errors.expiryMonth && (
                                            <span id="expiryMonth-error" className="checkout-error" role="alert">
                                                {errors.expiryMonth}
                                            </span>
                                        )}
                                    </div>

                                    <div className="checkout-field">
                                        <label htmlFor="expiryYear">Year</label>
                                        <input
                                            id="expiryYear"
                                            aria-invalid={Boolean(errors.expiryYear)}
                                            aria-describedby={errors.expiryYear ? "expiryYear-error" : undefined}
                                            name="expiryYear"
                                            value={form.expiryYear}
                                            onChange={handleChange}
                                            placeholder="YYYY"
                                            inputMode="numeric"
                                            maxLength={4}
                                            required
                                        />
                                        {errors.expiryYear && (
                                            <span id="expiryYear-error" className="checkout-error" role="alert">
                                                {errors.expiryYear}
                                            </span>
                                        )}
                                    </div>

                                    <div className="checkout-field">
                                        <label htmlFor="cvv">CVV</label>
                                        <input
                                            id="cvv"
                                            aria-invalid={Boolean(errors.cvv)}
                                            aria-describedby={errors.cvv ? "cvv-error" : undefined}
                                            name="cvv"
                                            type="password"
                                            value={form.cvv}
                                            onChange={handleChange}
                                            inputMode="numeric"
                                            autoComplete="cc-csc"
                                            placeholder="123"
                                            maxLength={4}
                                            required
                                        />
                                        {errors.cvv && (
                                            <span id="cvv-error" className="checkout-error" role="alert">
                                                {errors.cvv}
                                            </span>
                                        )}
                                    </div>
                                </div>
                            </section>
                        </div>

                        <aside className="checkout-card checkout-summary">
                            <h2>Order Summary</h2>
                            <p>Your selected records.</p>

                            {cartLoading ? (
                                <p>Loading your order...</p>
                            ) : cartError ? (
                                <>
                                    <p className="checkout-error" role="alert">
                                        {cartError}
                                    </p>
                                    {cartLoadFailed && <RetryButton onClick={retryCart} />}
                                </>
                            ) : !cart?.items?.length ? (
                                <p>Your cart is empty.</p>
                            ) : (
                                <div className="checkout-summary-items">
                                    {cart.items.map((item) => (
                                        <div
                                            className="checkout-summary-line"
                                            key={item.productId}
                                        >
                                            <div>
                                                <strong>{item.name}</strong>
                                                <span>
                                                    {item.quantity} × {formatPrice(item.price)}
                                                </span>
                                            </div>

                                            <strong>{formatPrice(item.lineTotal)}</strong>
                                        </div>
                                    ))}

                                    <div className="checkout-summary-total">
                                        <span>Total</span>
                                        <strong>{formatPrice(cart.total)}</strong>
                                    </div>
                                </div>
                            )}


                            {errors.submit && (
                                <p className="checkout-error" role="alert">
                                    {errors.submit}
                                </p>
                            )}
                            {stockConflict && (
                                <p className="checkout-error" role="alert">
                                    {stockConflict}. You weren’t charged. <a href="/cart">Return to your cart</a>
                                </p>
                            )}

                            {orderResult && (
                                <div className="checkout-success" role="status">
                                    <h3>Order placed successfully!</h3>
                                    <p>Order #{orderResult.id}</p>
                                    <p>
                                        Total: {formatPrice(orderResult.totalPrice)}
                                    </p>
                                    <p>Status: {orderResult.status}</p>
                                    {orderResult.invoiceNumber && (
                                        <p>Invoice: {orderResult.invoiceNumber}</p>
                                    )}
                                </div>
                            )}


                            <button
                                className="checkout-submit"
                                type="submit"
                                disabled={
                                    isSubmitting ||
                                    Boolean(orderResult) ||
                                    addressLoading ||
                                    cartLoading ||
                                    Boolean(cartError) ||
                                    Boolean(stockConflict) ||
                                    !cart?.items?.length
                                }
                            >
                                {isSubmitting
                                    ? "Processing..."
                                    : orderResult
                                        ? "Order Placed"
                                        : "Place Order"}
                            </button>

                            <p className="checkout-note">
                                Demo checkout — use test card details only.
                            </p>
                        </aside>
                    </form>
                </div>
            </main>
            <Footer />
        </div>
    );
}
