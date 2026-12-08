import { useState } from "react";

export default function CoverImage({ src, children, ...imageProps }) {
  const [failedSource, setFailedSource] = useState(null);
  if (!src || failedSource === src) return children;

  return <img {...imageProps} src={src} onError={() => setFailedSource(src)} />;
}
