import { describe, expect, it } from "vitest";
import { testDatabaseUrl } from "./test-database";

describe("testDatabaseUrl", () => {
  it("points at <name>_test on the same server", () => {
    expect(testDatabaseUrl("postgresql://u:p@localhost:5433/tracklane")).toBe(
      "postgresql://u:p@localhost:5433/tracklane_test",
    );
  });

  it("does not add _test twice", () => {
    expect(testDatabaseUrl("postgresql://u:p@localhost:5433/tracklane_test")).toBe(
      "postgresql://u:p@localhost:5433/tracklane_test",
    );
  });

  it.each([undefined, "", "postgresql://u:p@localhost:5433"])("throws for %j", (url) => {
    expect(() => testDatabaseUrl(url)).toThrow();
  });
});
