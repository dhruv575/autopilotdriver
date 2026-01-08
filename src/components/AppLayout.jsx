import React from "react";
import "../App.css";

export const AppLayout = ({ children, rightActions, tabs, activeTab, onTabChange }) => {
  return (
    <div className="app-shell">
      <header className="app-shell__header">
        <div>
          <p className="app-shell__eyebrow">Kalshifier Control</p>
          <h1>Kalshi Column</h1>
          {tabs && (
            <div className="app-shell__tabs">
              {tabs.map((tab) => (
                <button
                  key={tab.value}
                  className={`tab-toggle ${activeTab === tab.value ? "tab-toggle--active" : ""}`}
                  onClick={() => onTabChange?.(tab.value)}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          )}
        </div>
        <div className="app-shell__env">
          {rightActions}
          <span className="badge">PRODUCTION</span>
        </div>
      </header>
      <main className="app-shell__content">{children}</main>
    </div>
  );
};
