import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "leaflet/dist/leaflet.css";
import "./index.css";
import App from "./App";
import { applyAppearance, loadAppearance } from "./logic/appearance";

// Sätt tema och färg innan appen ritas, så att sidan inte blinkar till i fel färg.
applyAppearance(loadAppearance());

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
