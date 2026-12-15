// What the order history shows about returns (SCRUM-241), by order id:
// { canReturn: true when something can still be sent back, statuses: ["PENDING", ...] }.
import { useEffect, useState } from "react";
import { getMyReturns, getReturnOptions } from "../services/returnsApi.js";
import { isRecentOrder } from "../utils/returnStatus.js";

export default function useOrderReturns(token, orders) {
  const [returns, setReturns] = useState({});

  useEffect(() => {
    const delivered = orders.filter((order) => order.status === "DELIVERED");
    if (!token || delivered.length === 0) return undefined;

    const controller = new AbortController();
    const merge = (orderId, values) =>
      setReturns((current) => ({ ...current, [orderId]: { ...current[orderId], ...values } }));
    // A problem here only hides the return details, the order list itself still works.
    const ignore = () => {};

    getMyReturns(token, controller.signal)
      .then((requests) => {
        const byOrder = new Map();
        for (const request of requests) {
          if (!byOrder.has(request.orderId)) byOrder.set(request.orderId, new Set());
          byOrder.get(request.orderId).add(request.status);
        }
        byOrder.forEach((statuses, orderId) => merge(orderId, { statuses: [...statuses] }));
      })
      .catch(ignore);

    delivered
      .filter((order) => isRecentOrder(order.createdAt))
      .forEach((order) => {
        getReturnOptions(token, order.id, controller.signal)
          .then((options) => merge(order.id, { canReturn: options.canReturn }))
          .catch(ignore);
      });

    return () => controller.abort();
  }, [token, orders]);

  return returns;
}
