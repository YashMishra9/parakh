import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { APP_NAME } from "../../src/shared/config.js";
import { App } from "./App.js";
import "./tokens.css";
import "./styles.css";

document.title = APP_NAME;

const root = document.getElementById("root");
if (!root) {
  throw new Error("Missing #root element");
}

createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
