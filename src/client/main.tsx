import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import { RecoveryBoundary } from "./components/recovery";
import "./index.css";

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <RecoveryBoundary>
      <App />
    </RecoveryBoundary>
  </React.StrictMode>
);
