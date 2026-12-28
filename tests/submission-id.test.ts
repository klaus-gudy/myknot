import { afterEach, expect, test, vi } from "vitest";
import { newSubmissionId } from "@/lib/submission-id";

afterEach(() => vi.unstubAllGlobals());

test("is different every time", () => {
  const ids = Array.from({ length: 1000 }, newSubmissionId);
  expect(new Set(ids).size).toBe(1000);
  for (const id of ids) expect(id).toMatch(/^[0-9a-f]{32}$/);
});

test("works where the browser has no randomUUID, as on a plain http address", () => {
  vi.stubGlobal("crypto", { getRandomValues: crypto.getRandomValues.bind(crypto) });
  expect(newSubmissionId()).toMatch(/^[0-9a-f]{32}$/);
});
