import React, { useState } from "react";
import { GATE_PASSWORD } from "../config/api";

const PasswordGate = ({ onUnlock }) => {
  const [input, setInput] = useState("");
  const [error, setError] = useState("");

  const handleSubmit = (event) => {
    event.preventDefault();
    if (!GATE_PASSWORD) {
      setError("Password not configured.");
      return;
    }
    if (input === GATE_PASSWORD) {
      setError("");
      onUnlock();
    } else {
      setError("Incorrect password.");
    }
  };

  return (
    <section className="gate">
      <div className="gate__card">
        <p className="app-shell__eyebrow">Restricted</p>
        <h2>Enter Ops Password</h2>
        <form onSubmit={handleSubmit}>
          <input
            type="password"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Password"
            className="gate__input"
          />
          {error && <p className="gate__error">{error}</p>}
          <button type="submit" className="gate__button">
            Unlock Kalshifier
          </button>
        </form>
      </div>
    </section>
  );
};

export default PasswordGate;
