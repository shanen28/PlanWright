import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { ErrorBoundary } from "./ui/ErrorBoundary";
import { useSceneStore } from "./store/sceneStore";
import { useToolStore } from "./store/toolStore";

if (import.meta.env.DEV) {
  // Dev-only handle for debugging and browser-driven checks.
  Object.assign(window, { __stores: { scene: useSceneStore, tool: useToolStore } });
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </StrictMode>,
);
