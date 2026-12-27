import { useEffect, useRef, useState } from "react";

const STARS = [1, 2, 3, 4, 5];

// Arrow keys move between the stars; the last one wraps round to the first.
const KEY_STEPS = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 };

function starAfterKey(key, star) {
  if (key === "Home") return 1;
  if (key === "End") return STARS.length;
  const step = KEY_STEPS[key];
  return step ? ((star - 1 + step + STARS.length) % STARS.length) + 1 : null;
}

// Five clickable stars. `value` is the saved rating (0 = none yet). Whole stars only,
// because the API rejects anything but 1 to 5.
export default function StarRating({
  value = 0,
  onChange,
  disabled = false,
  label = "Your rating",
}) {
  const [hovered, setHovered] = useState(0);
  const [focused, setFocused] = useState(0);
  const shown = hovered || value;
  // Tab stops on the group once: on the focused star, else the saved one, else the first.
  const tabStop = focused || value || 1;
  const buttons = useRef([]);
  const returnTo = useRef(0);

  // Saving disables the stars, which drops keyboard focus, so give it back afterwards.
  useEffect(() => {
    if (disabled || !returnTo.current) return;
    buttons.current[returnTo.current - 1]?.focus();
    returnTo.current = 0;
  }, [disabled]);

  // Arrows only move and preview. Enter or Space saves, so passing over a star never does.
  function handleKeyDown(event, star) {
    const next = starAfterKey(event.key, star);
    if (next === null) return;
    event.preventDefault();
    buttons.current[next - 1]?.focus();
  }

  function handleClick(event, star) {
    if (document.activeElement === event.currentTarget) returnTo.current = star;
    onChange(star);
  }

  return (
    <div className="star-rating" role="radiogroup" aria-label={label}>
      {STARS.map((star) => (
        <button
          key={star}
          ref={(element) => {
            buttons.current[star - 1] = element;
          }}
          tabIndex={tabStop === star ? 0 : -1}
          type="button"
          role="radio"
          aria-checked={value === star}
          aria-label={`${star} ${star === 1 ? "star" : "stars"}`}
          className={`star-button${star <= shown ? " is-filled" : ""}`}
          disabled={disabled}
          onClick={(event) => handleClick(event, star)}
          onKeyDown={(event) => handleKeyDown(event, star)}
          onMouseEnter={() => setHovered(star)}
          onMouseLeave={() => setHovered(0)}
          onFocus={() => {
            setHovered(star);
            setFocused(star);
          }}
          onBlur={() => {
            setHovered(0);
            setFocused(0);
          }}
        >
          <span aria-hidden="true">★</span>
        </button>
      ))}
    </div>
  );
}
