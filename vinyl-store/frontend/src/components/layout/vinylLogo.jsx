//the store logo: a record with a burgundy label next to the VINYL wordmark
//used in the navbar and the footer, the link around it is added by them
export default function VinylLogo({ size = "small" }) {
  return (
    <span className={`vinyl-logo vinyl-logo-${size}`}>
      <svg className="vinyl-logo-mark" viewBox="0 0 48 48" aria-hidden="true" focusable="false">
        <circle cx="24" cy="24" r="23" fill="#15110d" />
        <circle cx="24" cy="24" r="22.2" fill="none" stroke="#f5ecd9" strokeOpacity=".6" strokeWidth=".8" />
        <circle cx="24" cy="24" r="19" fill="none" stroke="#f5ecd9" strokeOpacity=".12" strokeWidth=".6" />
        <circle cx="24" cy="24" r="16.5" fill="none" stroke="#f5ecd9" strokeOpacity=".12" strokeWidth=".6" />
        <circle cx="24" cy="24" r="14" fill="none" stroke="#f5ecd9" strokeOpacity=".12" strokeWidth=".6" />
        <path d="M10.5 13.5a17 17 0 0 1 9-6.3" fill="none" stroke="#f5ecd9" strokeOpacity=".45" strokeWidth="1.4" strokeLinecap="round" />
        <circle className="vinyl-logo-label" cx="24" cy="24" r="9" fill="#8f1430" />
        <circle cx="24" cy="24" r="6.4" fill="none" stroke="#f5ecd9" strokeOpacity=".4" strokeWidth=".6" />
        <circle cx="24" cy="24" r="1.8" fill="#f5ecd9" />
      </svg>
      <span className="vinyl-logo-word">VINYL</span>
    </span>
  );
}
