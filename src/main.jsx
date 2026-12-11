// Punto de entrada. Sin <StrictMode>: en desarrollo monta los efectos dos veces, y la escena
// (renderer WebGPU, audio, oyentes globales) está pensada para montarse una sola vez.
import { createRoot } from "react-dom/client";
import { App } from "./App.jsx";

createRoot(document.getElementById("root")).render(<App />);
