import { describe, expect, it, vi } from "vitest";
import { duration } from "./gradingApi";
import { isChunkFailure, shouldReloadFor } from "./errors";
import { buildPreviewDocument } from "./previewDocument";
import { isContestProject } from "./session";
import { timeAgo } from "./utils";

vi.mock("./auth-client", () => ({ signOut: vi.fn() }));
vi.mock("./indexedDB", () => ({ clearLocalProjects: vi.fn() }));

it("duration", () => {
  expect([0, 59, 75, 3600, 3725].map(duration)).toEqual(["0s", "59s", "1m 15s", "1h 0m 0s", "1h 2m 5s"]);
});

it("timeAgo", () => {
  const ago = (seconds: number) => timeAgo(new Date(Date.now() - seconds * 1000));
  expect([5, 120, 7200, 3 * 86_400].map(ago)).toEqual(["just now", "2 min ago", "2 h ago", "3 d ago"]);
});

it("contest projects are told apart by their name", () => {
  expect(["Cup · contest ab12", "Cup", "contest ab12", "Cup · contest zzzz"].map(isContestProject)).toEqual([true, false, false, false]);
});

describe("the preview document", () => {
  const build = (html: string, css = "", js = "") => buildPreviewDocument({ html, css, js });

  it("puts nothing of ours after unfinished markup", () => {
    const page = build("<h1>Hi</h1><!-- unfinished", "h1{}", "let a");
    expect(page.indexOf("h1{}")).toBeLessThan(page.indexOf("<h1>Hi</h1>"));
    expect(page.indexOf("let a")).toBeLessThan(page.indexOf("<h1>Hi</h1>"));
  });

  it("the user's code can't end our tags", () => {
    const page = build("", "</style><b>", "'</script>'");
    expect(page.match(/<\/style/g)).toHaveLength(1);
    expect(page.match(/<\/script>/g)).toHaveLength(1);
  });

  it("uses the user's own head, and isn't fooled by <header>", () => {
    expect(build("<html><head><title>T</title></head></html>").match(/<head/g)).toHaveLength(1);
    expect(build("<body><header>H</header></body>")).toMatch(/^<!DOCTYPE html><html><head>/);
  });
});

it("a missing part of the app reloads the page, once a minute at most", () => {
  const gone = Object.assign(new Error("Loading chunk 12 failed"), { name: "ChunkLoadError" });
  expect([isChunkFailure(gone), isChunkFailure(new Error("x is undefined"))]).toEqual([true, false]);
  expect(shouldReloadFor(gone)).toBe(true);
  sessionStorage.setItem("framerush:reloadedAfterError", String(Date.now()));
  expect(shouldReloadFor(gone)).toBe(false);
});
