import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import Holiday from "./Holiday";
import { followTheme } from "./settings";
import "./style.css";

// The chosen theme, before the first paint.
followTheme();

const root = document.getElementById("root");
if (!root) {
  throw new Error("index.html has no #root element");
}

createRoot(root).render(
  <StrictMode>
    <App />
    <Holiday />
  </StrictMode>,
);
