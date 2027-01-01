import { formatPrice } from "../../utils/productFormat.js";
import "../../styles/productPrice.css";

export default function ProductPrice({ price, originalPrice }) {
  const current = Number(price);
  const original = Number(originalPrice);
  if (!(original > current && current >= 0 && Number.isFinite(original))) {
    return formatPrice(price);
  }

  const percent = Math.round(((original - current) * 100) / original);
  return (
    <span className="discounted-price">
      {formatPrice(current)}
      <del>{formatPrice(original)}</del>
      <strong>{percent}% off</strong>
    </span>
  );
}
