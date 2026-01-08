import { render, screen } from "@testing-library/react";
import App from "./App";

test("renders Kalshifier title", () => {
  render(<App />);
  expect(screen.getByText(/Kalshi Column/i)).toBeInTheDocument();
});
