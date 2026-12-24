import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App.jsx";
import { installWindowOpenGuard } from "./utils/network.js";
import "./index.css";

installWindowOpenGuard();

createRoot(document.getElementById("root")).render(
  <StrictMode>
    <App />
  </StrictMode>
);
