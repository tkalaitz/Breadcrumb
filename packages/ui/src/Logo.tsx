import logoOnDark from "./brand/logo-on-dark.png";
import logoOnLight from "./brand/logo-on-light.png";

/**
 * The Breadcrumb wordmark. Both versions are rendered and CSS shows the one that suits the colour scheme,
 * so the switch follows the system setting without JavaScript. The hidden one isn't announced by screen readers.
 */
export function Logo({ height = 28 }: { height?: number }) {
  return (
    // The height is a custom property, so a page's CSS can still resize the logo (for example, on small screens).
    <span className="logo" style={{ "--logo-height": `${height}px` } as React.CSSProperties}>
      <img className="logo-light" src={logoOnLight} alt="Breadcrumb" />
      <img className="logo-dark" src={logoOnDark} alt="Breadcrumb" />
    </span>
  );
}
