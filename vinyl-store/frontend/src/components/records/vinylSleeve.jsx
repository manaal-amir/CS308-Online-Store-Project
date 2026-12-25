import CoverImage from "./coverImage.jsx";

//wraps an album cover in a sleeve with a record behind it
//when the card is hovered or focused the sleeve slides left and the record slides out and spins
//the record's centre label shows the same cover, so every record looks like its own pressing
export default function VinylSleeve({ imageUrl, children }) {
  return (
    <span className="vinyl-sleeve">
      <span className="vinyl-sleeve-disc" aria-hidden="true">
        <span className="vinyl-sleeve-spin">
          <span className="vinyl-sleeve-label">
            <CoverImage src={imageUrl} alt="" loading="lazy" />
          </span>
        </span>
      </span>
      <span className="vinyl-sleeve-cover">{children}</span>
    </span>
  );
}
