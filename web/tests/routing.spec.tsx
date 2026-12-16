// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";

const authState = vi.hoisted(() => ({ user: null as { role: string } | null, loading: false }));
vi.mock("../src/lib/auth", () => ({ useAuth: () => authState }));

import ErrorBoundary from "../src/components/ErrorBoundary";
import ProtectedRoute, { homeForRole } from "../src/components/layouts/ProtectedRoute";

describe("Role Routing", () => {
  afterEach(cleanup);

  it("maps all role homes correctly", () => {
    expect(homeForRole("SUPER_ADMIN")).toBe("/platform");
    expect(homeForRole("OPERATOR")).toBe("/operator");
    expect(homeForRole("INDUSTRY_BUYER")).toBe("/app");
    expect(homeForRole("FACULTY")).toBe("/bookings");
    expect(homeForRole("RESEARCHER")).toBe("/bookings");
    expect(homeForRole("INSTITUTION_ADMIN")).toBe("/admin");
    expect(homeForRole("LAB_MANAGER")).toBe("/admin");
  });

  it("renders a resilient error fallback", () => {
    const Broken = () => {
      throw new Error("render failure");
    };
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    render(
      <ErrorBoundary>
        <Broken />
      </ErrorBoundary>,
    );
    expect(screen.getByRole("alert")).toBeInTheDocument();
    expect(screen.getByText("Something went wrong")).toBeInTheDocument();
  });

  it("renders public legal page content", async () => {
    const Terms = (await import("../src/pages/public/Terms")).default;
    render(<Terms />);
    expect(screen.getByRole("heading", { name: "Terms of Use" })).toBeInTheDocument();
  });

  it("redirects anonymous users to login and disallowed roles to their workspace", () => {
    authState.user = null;
    const renderProtected = () => render(
      <MemoryRouter initialEntries={["/admin"]}>
        <Routes>
          <Route path="/login" element={<p>Login screen</p>} />
          <Route path="/app" element={<p>Buyer workspace</p>} />
          <Route path="/admin" element={
            <ProtectedRoute roles={["INSTITUTION_ADMIN"]}><p>Admin content</p></ProtectedRoute>
          } />
        </Routes>
      </MemoryRouter>,
    );
    renderProtected();
    expect(screen.getByText("Login screen")).toBeInTheDocument();

    cleanup();
    authState.user = { role: "INDUSTRY_BUYER" };
    renderProtected();
    expect(screen.getByText("Buyer workspace")).toBeInTheDocument();
  });
});
