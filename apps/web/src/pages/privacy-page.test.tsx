import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { CONTACT_EMAIL } from "../lib/contact";
import { apiError, mockFetch } from "../test/mock-fetch";
import { renderApp } from "../test/render";

const signedOut = () => apiError(401, "UNAUTHENTICATED", "Login required");
const MAIL = `mailto:${CONTACT_EMAIL}`;

describe("the privacy page", () => {
  it("opens for everybody without asking the API for anything", async () => {
    const { calls } = mockFetch({});
    const { router } = renderApp("/privacy");

    await screen.findByRole("heading", { level: 1, name: "Privacy" });
    expect(router.state.location.pathname).toBe("/privacy");
    expect(document.title).toBe("Privacy · TrackLane");
    expect(calls).toHaveLength(0);
  });

  it("gives the contact address for a copy, a deletion or a question", async () => {
    mockFetch({});
    renderApp("/privacy");

    const links = await screen.findAllByRole("link", { name: CONTACT_EMAIL });
    expect(links.map((link) => link.getAttribute("href"))).toEqual([MAIL, MAIL]);
  });

  it("leaves the next screen at its top", async () => {
    mockFetch({ "GET /auth/me": signedOut });
    const { router } = renderApp("/privacy");
    const user = userEvent.setup();
    const home = await screen.findByRole("link", { name: "tracklane" });
    document.documentElement.scrollTop = 400;

    await user.click(home);

    await waitFor(() => expect(router.state.location.pathname).toBe("/"));
    expect(document.documentElement.scrollTop).toBe(0);
  });
});

describe("the ways to the privacy page", () => {
  it("is in the landing page footer, next to the contact address", async () => {
    mockFetch({ "GET /auth/me": signedOut });
    renderApp("/");

    const footer = within(await screen.findByRole("contentinfo"));
    expect(footer.getByRole("link", { name: "Privacy" }).getAttribute("href")).toBe("/privacy");
    expect(footer.getByRole("link", { name: "Contact" }).getAttribute("href")).toBe(MAIL);
  });

  it("opens in a new tab from sign-up, so the form keeps what was typed", async () => {
    mockFetch({ "GET /auth/me": signedOut });
    renderApp("/signup");

    const link = await screen.findByRole("link", { name: "What TrackLane stores about you" });
    expect(link.getAttribute("href")).toBe("/privacy");
    expect(link.getAttribute("target")).toBe("_blank");
  });
});
