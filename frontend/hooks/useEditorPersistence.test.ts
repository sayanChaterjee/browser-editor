import { renderHook } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { fakeServer, pass } from "../test/server";
import { saveLocalProject } from "../lib/indexedDB";
import { useEditorPersistence } from "./useEditorPersistence";

vi.mock("../lib/indexedDB", () => ({ saveLocalProject: vi.fn(async () => {}) }));
const SAVE = "/api/v1/code/save";
const contest = {
  html: "a",
  css: "b",
  js: "c",
  timeLeft: 90,
  projectName: "Final",
  projectId: "p1",
  userId: "u1",
  contestStarted: true,
  isLoading: false,
};

beforeEach(() => {
  vi.useFakeTimers();
  vi.mocked(saveLocalProject).mockClear();
});

it("keeps saving while someone types without a pause: locally every 2 s, to the server every 10 s", async () => {
  const server = fakeServer({ [`POST ${SAVE}`]: {} });
  const { rerender } = renderHook((props) => useEditorPersistence(props), { initialProps: contest });
  for (let i = 1; i <= 21; i++) {
    rerender({ ...contest, html: `a${i}` });
    await pass(500);
  }
  expect(saveLocalProject).toHaveBeenCalledTimes(5);
  expect(server.to("POST", SAVE).map((c) => c.body)).toEqual([{ name: "Final", html: "a20", css: "b", js: "c", timeLeft: 90 }]);
});

it("says when the server doesn't have the code, until it does again", async () => {
  let up = false;
  fakeServer({ [`POST ${SAVE}`]: () => ({ status: up ? 200 : 503 }) });
  const { result } = renderHook(() => useEditorPersistence(contest));
  await pass(10_000);
  expect(result.current.syncFailed).toBe(true);
  up = true;
  await pass(10_000);
  expect(result.current.syncFailed).toBe(false);
});

it("outside a contest it only keeps the local copy", async () => {
  const server = fakeServer({});
  renderHook(() => useEditorPersistence({ ...contest, contestStarted: false }));
  await pass(30_000);
  expect(server.calls).toHaveLength(0);
  expect(saveLocalProject).toHaveBeenCalledTimes(15);
});

it("saves nothing while the project is still loading", async () => {
  const server = fakeServer({});
  renderHook(() => useEditorPersistence({ ...contest, isLoading: true }));
  await pass(30_000);
  expect(server.calls).toHaveLength(0);
  expect(saveLocalProject).not.toHaveBeenCalled();
});
