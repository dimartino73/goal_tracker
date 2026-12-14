import { createRoot } from "react-dom/client";
import "./lib/update";
import App from "./App";
import { initDesktop } from "./lib/desktop";
import "./styles.css";

// Bara i Mac-appen: menyradstext och kortkommandon för timern. Gör inget i webbläsaren.
initDesktop();

createRoot(document.getElementById("root")!).render(<App />);
