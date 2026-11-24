import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { chromeBridge, inExtension } from "./bridge";
// Geist ships with the extension: the panel loads nothing from other servers.
import "@fontsource-variable/geist";
import "@breadcrumb/ui/ui.css";
import "./panel.css";

// Development builds in Chrome (npm run dev:chrome): when only the panel was rebuilt, the background asks it to reload.
if (import.meta.env.MODE === "development" && inExtension) {
  chrome.runtime.onMessage.addListener((message: { type?: string } | undefined) => {
    if (message?.type === "bc:dev:reload-panel") location.reload();
  });
}

// Outside Chrome (npm run dev), the panel runs against a simulated Doc.
const bridge = inExtension ? chromeBridge : (await import("./fixture")).fixtureBridge();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App bridge={bridge} />
  </StrictMode>,
);
