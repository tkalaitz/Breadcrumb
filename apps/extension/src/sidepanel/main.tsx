import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { chromeBridge, inExtension } from "./bridge";
import "@breadcrumb/ui/ui.css";
import "./panel.css";

// Outside Chrome (npm run dev), the panel runs against a simulated Doc.
const bridge = inExtension ? chromeBridge : (await import("./fixture")).fixtureBridge();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App bridge={bridge} />
  </StrictMode>,
);
