
import { useCallback, useEffect, useState } from "react";

import {
  addAuthenticatedCartItem,
  getAuthenticatedCart,
  removeAuthenticatedCartItem,
  updateAuthenticatedCartItem,
} from "../services/cartApi.js";

import {
  getAuthSession,
  expireAuthSession,
  subscribeToAuthSession,
} from "../utils/authSession.js";

import {
  addToGuestCart,
  getGuestCart,
  mergeGuestCartAfterLogin,
  removeFromGuestCart,
  subscribeToGuestCart,
  updateGuestCartItem,
  waitForGuestCartMerge,
} from "../utils/guestCart.js";

const CART_CHANGED_EVENT = "authenticated-cart-changed";

function isValidSession(session) {
  return Boolean(session?.token && session.user?.id != null);
}

function cartUnavailable(session) {
  return isValidSession(session) && session.user.role !== "CUSTOMER";
}

export function notifyAuthenticatedCartChanged() {
  window.dispatchEvent(new Event(CART_CHANGED_EVENT));
}

export default function useCart() {
  const [session, setSession] = useState(getAuthSession);

  const [items, setItems] = useState(() =>
    isValidSession(session) ? [] : getGuestCart()
  );

  const [loading, setLoading] = useState(() =>
    isValidSession(session) && !cartUnavailable(session)
  );

  const [error, setError] = useState("");

  const refresh = useCallback(async (showLoading = true) => {
    const currentSession = getAuthSession();
    setSession(currentSession);

    if (cartUnavailable(currentSession)) {
      setItems([]);
      setError("");
      setLoading(false);
      return [];
    }

    if (!isValidSession(currentSession)) {
      const guestItems = getGuestCart();

      setItems(guestItems);
      setError("");
      setLoading(false);

      return guestItems;
    }

    if (showLoading) setLoading(true);
    setError("");

    let mergeError = "";

    try {
      try {
        await waitForGuestCartMerge();

        if (getGuestCart().length > 0) {
          await mergeGuestCartAfterLogin(
            currentSession.token,
            import.meta.env.VITE_API_BASE_URL || ""
          );
        }
      } catch (mergeFailure) {
        mergeError = `Guest cart sync failed: ${mergeFailure.message}`;
      }

      const result = await getAuthenticatedCart(
        currentSession.token
      );

      if (!Array.isArray(result?.items)) {
        throw new Error(
          "The server returned an invalid cart response."
        );
      }

      if (getAuthSession()?.token === currentSession.token) {
        setItems(result.items);
        setError(mergeError);
      }

      return result.items;
    } catch (requestError) {
      if (requestError.status === 401) {
        expireAuthSession(currentSession.token);
        if (!getAuthSession()) {
          setSession(null);
          setItems(getGuestCart());
          setError("Your session has expired. Please sign in again.");
        }
      } else {
        setError(requestError.message);
      }

      throw requestError;
    } finally {
      if (showLoading) setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;

    const load = () => {
      if (!active) return;

      refresh().catch(() => {
        // Errors are stored in the hook state.
      });
    };

    const unsubscribe = subscribeToGuestCart(() => {
      if (active && !isValidSession(getAuthSession())) {
        setItems(getGuestCart());
      }
    });

    const unsubscribeAuth = subscribeToAuthSession((event) => {
      setSession(getAuthSession());
      if (!event || event.detail.expired) load();
    });
    window.addEventListener(CART_CHANGED_EVENT, load);

    load();

    return () => {
      active = false;
      unsubscribe();

      unsubscribeAuth();
      window.removeEventListener(CART_CHANGED_EVENT, load);
    };
  }, [refresh]);

  function add(productId, quantity = 1, stock) {
    const currentSession = getAuthSession();
    if (cartUnavailable(currentSession)) throw new Error("Only customer accounts can use the cart.");

    if (!isValidSession(currentSession)) {
      return addToGuestCart(
        Number(productId),
        quantity,
        Number(stock)
      );
    }

    return (async () => {
      await waitForGuestCartMerge();

      await addAuthenticatedCartItem(
        currentSession.token,
        Number(productId),
        quantity
      );

      const updatedItems = await refresh();

      notifyAuthenticatedCartChanged();

      return updatedItems.find(
        (item) =>
          Number(item.productId) === Number(productId)
      );
    })();
  }

  function update(productId, quantity, stock) {
    const currentSession = getAuthSession();
    if (cartUnavailable(currentSession)) throw new Error("Only customer accounts can use the cart.");

    if (!isValidSession(currentSession)) {
      return updateGuestCartItem(
        Number(productId),
        quantity,
        Number(stock)
      );
    }

    if (quantity === 0) {
      return remove(productId);
    }

    return (async () => {
      await waitForGuestCartMerge();

      await updateAuthenticatedCartItem(
        currentSession.token,
        Number(productId),
        quantity
      );

      const updatedItems = await refresh();

      notifyAuthenticatedCartChanged();

      return updatedItems;
    })();
  }

  function remove(productId) {
    const currentSession = getAuthSession();
    if (cartUnavailable(currentSession)) throw new Error("Only customer accounts can use the cart.");

    if (!isValidSession(currentSession)) {
      return removeFromGuestCart(Number(productId));
    }

    return (async () => {
      await waitForGuestCartMerge();

      await removeAuthenticatedCartItem(
        currentSession.token,
        Number(productId)
      );

      const updatedItems = await refresh();

      notifyAuthenticatedCartChanged();

      return updatedItems;
    })();
  }

  return {
    items,
    loading,
    error,
    isAuthenticated: isValidSession(session),
    canUseCart: !cartUnavailable(session),
    add,
    update,
    remove,
    refresh,
  };
}
