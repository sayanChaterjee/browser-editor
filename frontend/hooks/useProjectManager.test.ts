import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeServer, pass } from "../test/server";
import type { LocalProject } from "../lib/indexedDB";
import { INITIAL_HTML } from "../utils/constants";
import { useProjectManager } from "./useProjectManager";

const { router, local, query } = vi.hoisted(() => ({
  router: { push: vi.fn() },
  local: new Map<string, unknown>(),
  query: { projectId: null as string | null },
}));
vi.mock("next/navigation", () => ({
  useRouter: () => router,
  useSearchParams: () => ({ get: () => query.projectId }),
}));
vi.mock("../lib/auth-client", () => ({ signOut: vi.fn() }));
vi.mock("../lib/indexedDB", () => ({
  getLocalProject: async (id: string) => local.get(id),
  getAllLocalProjects: async () => [...local.values()],
  clearMismatchingProjects: async () => {},
  deleteLocalProject: async (id: string) => void local.delete(id),
}));

const PROFILE = "GET /api/v1/user/profile";
const LIST = "GET /api/v1/code";
const SAVE = "POST /api/v1/code/save";
const SYNC = "PATCH /api/v1/code/sync/p1";
const user = { id: "u1", name: "Ana", email: "ana@example.com", createdAt: "2026-01-01T00:00:00.000Z" };
const project = (over = {}) => ({
  _id: "p1",
  name: "One",
  html: "<p>1</p>",
  css: "p{}",
  js: "let a",
  updatedAt: "2026-02-01T00:00:00.000Z",
  ...over,
});
const copy = (over = {}): LocalProject => ({
  id: "p1",
  userId: "u1",
  name: "One",
  html: "<p>local</p>",
  css: "",
  js: "",
  updatedAt: "2026-03-01T00:00:00.000Z",
  isSynced: true,
  ...over,
});

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(console, "log").mockImplementation(() => {});
  local.clear();
  query.projectId = null;
});

async function open() {
  const onLogout = vi.fn();
  const showToast = vi.fn();
  const { result } = renderHook(() => useProjectManager({ onLogout, showToast }));
  await pass(0);
  return { result, onLogout, showToast };
}

describe("opening practice", () => {
  it("opens the newest practice project, not a contest's", async () => {
    fakeServer({ [PROFILE]: user, [LIST]: [project({ _id: "p9", name: "Cup · contest ab12" }), project()] });
    const { result } = await open();
    expect([result.current.projectId, result.current.html, result.current.isLoading]).toEqual(["p1", "<p>1</p>", false]);
  });

  it("a newer copy in this browser wins over the server's", async () => {
    local.set("p1", copy());
    fakeServer({ [PROFILE]: user, [LIST]: [project()] });
    expect((await open()).result.current.html).toBe("<p>local</p>");
  });

  it("an older one doesn't", async () => {
    local.set("p1", copy({ updatedAt: "2026-01-15T00:00:00.000Z" }));
    fakeServer({ [PROFILE]: user, [LIST]: [project()] });
    expect((await open()).result.current.html).toBe("<p>1</p>");
  });

  it("opens the project in the link, and starter code where it has none", async () => {
    query.projectId = "p2";
    const second = project({ _id: "p2", name: "Two", html: " " });
    fakeServer({ [PROFILE]: user, [LIST]: [project(), second], "GET /api/v1/code/p2": second });
    const { result } = await open();
    expect([result.current.projectId, result.current.html]).toEqual(["p2", INITIAL_HTML]);
  });

  it("a project deleted elsewhere is closed and its local copy forgotten", async () => {
    localStorage.setItem("ceditor:lastUser", "u1");
    local.set("gone", copy({ id: "gone", name: "Gone" }));
    fakeServer({ [PROFILE]: user, [LIST]: [] });
    const { result } = await open();
    expect([result.current.projectId, result.current.html]).toEqual([null, ""]);
    expect(local.has("gone")).toBe(false);
    expect(result.current.showCreateModal).toBe(true);
  });

  it("opens this browser's copy at once; edits made before the server answers are kept", async () => {
    localStorage.setItem("ceditor:lastUser", "u1");
    local.set("p1", copy({ updatedAt: "2026-01-15T00:00:00.000Z" }));
    const answer: { list?: () => void } = {};
    const server = fakeServer({ [PROFILE]: user, [LIST]: [project()], [SYNC]: {} });
    const answering = globalThis.fetch;
    vi.stubGlobal("fetch", async (input: string, init?: RequestInit) => {
      if (input === "/api/v1/code") await new Promise<void>((resolve) => (answer.list = resolve));
      return answering(input, init);
    });
    const { result } = await open();
    expect([result.current.html, result.current.isLoading]).toEqual(["<p>local</p>", false]);
    act(() => result.current.setHtml("<p>typed</p>"));
    answer.list!();
    await pass(1_500);
    expect(result.current.html).toBe("<p>typed</p>");
    expect(server.to("PATCH", "/api/v1/code/sync/p1").map((c) => c.body)).toEqual([{ html: "<p>typed</p>" }]);
  });

  it("a new account waits for its starter project", async () => {
    let asked = 0;
    fakeServer({
      [PROFILE]: { ...user, createdAt: new Date().toISOString() },
      [LIST]: () => ({ body: ++asked < 3 ? [] : [project({ name: "Starter" })] }),
    });
    const { result } = await open();
    expect(result.current.isLoading).toBe(true);
    await pass(4_000);
    expect([result.current.projectName, result.current.showCreateModal]).toEqual(["Starter", false]);
  });

  it("signed out: says so and asks for nothing else", async () => {
    const server = fakeServer({ [PROFILE]: () => ({ status: 401 }) });
    const { onLogout } = await open();
    expect(onLogout).toHaveBeenCalledTimes(1);
    expect(server.calls).toHaveLength(1);
  });

  it("when the projects can't be loaded it says so and tries again by itself", async () => {
    let up = false;
    fakeServer({ [PROFILE]: user, [LIST]: () => (up ? { body: [project()] } : { status: 503 }) });
    const { result } = await open();
    expect(result.current.loadFailed).toBe(true);
    up = true;
    await pass(10_000);
    expect([result.current.loadFailed, result.current.projectId]).toEqual([false, "p1"]);
  });
});

describe("autosave", () => {
  it("sends only what changed, 1.5 s after the last edit", async () => {
    const server = fakeServer({ [PROFILE]: user, [LIST]: [project()], [SYNC]: {} });
    const { result } = await open();
    act(() => result.current.setCss("p{color:red}"));
    await pass(1_000);
    act(() => result.current.setCss("p{color:blue}"));
    await pass(1_400);
    expect(server.to("PATCH", "/api/v1/code/sync/p1")).toHaveLength(0);
    await pass(200);
    expect(server.to("PATCH", "/api/v1/code/sync/p1").map((c) => c.body)).toEqual([{ css: "p{color:blue}" }]);
    await pass(20_000);
    expect(server.to("PATCH", "/api/v1/code/sync/p1")).toHaveLength(1);
  });

  it("a failed one is shown and retried every 5 s until it works", async () => {
    let up = false;
    const server = fakeServer({ [PROFILE]: user, [LIST]: [project()], [SYNC]: () => ({ status: up ? 200 : 503 }) });
    const { result } = await open();
    act(() => result.current.setJs("let b"));
    await pass(1_500);
    expect(result.current.autosaveFailed).toBe(true);
    await pass(5_000);
    expect(server.to("PATCH", "/api/v1/code/sync/p1")).toHaveLength(2);
    up = true;
    await pass(5_000);
    expect(result.current.autosaveFailed).toBe(false);
    expect(server.to("PATCH", "/api/v1/code/sync/p1").at(-1)!.body).toEqual({ js: "let b" });
  });
});

it("a save that can't work says why", async () => {
  const tooBig = { message: "Each file can be at most 500 KB", code: "TOO_LARGE" };
  fakeServer({
    [PROFILE]: user,
    [LIST]: [project()],
    [SYNC]: () => ({ status: 413, body: tooBig }),
    [SAVE]: () => ({ status: 400, body: tooBig }),
  });
  const { result, showToast } = await open();
  act(() => result.current.setJs("let b"));
  await pass(1_500);
  expect([result.current.autosaveFailed, result.current.autosaveReason]).toEqual([true, tooBig.message]);
  await act(() => result.current.saveCode({ html: "", css: "", js: "let b" }));
  expect(showToast).toHaveBeenCalledWith("Not saved. Each file can be at most 500 KB. Your code is still in this browser.", "error");
});

describe("saving and creating", () => {
  it("Save sends the code it is given and settles the autosave", async () => {
    const server = fakeServer({ [PROFILE]: user, [LIST]: [project()], [SAVE]: { _id: "p1" } });
    const { result, showToast } = await open();
    act(() => result.current.setHtml("<p>2</p>"));
    await act(() => result.current.saveCode({ html: "<p>2</p>", css: "p{}", js: "let a" }));
    expect(server.to("POST", "/api/v1/code/save").map((c) => c.body)).toEqual([{ name: "One", html: "<p>2</p>", css: "p{}", js: "let a" }]);
    expect(showToast).toHaveBeenCalledWith("Code saved successfully!", "success");
    await pass(10_000);
    expect(server.to("PATCH", "/api/v1/code/sync/p1")).toHaveLength(0);
  });

  it("a failed Save is reported", async () => {
    fakeServer({ [PROFILE]: user, [LIST]: [project()], [SAVE]: () => ({ status: 500 }) });
    const { result, showToast } = await open();
    await act(() => result.current.saveCode({ html: "", css: "", js: "" }));
    expect(showToast).toHaveBeenCalledWith("Not saved. Request failed (500) Your code is still in this browser.", "error");
  });

  it("a name already in use is refused: saving by it would overwrite that project", async () => {
    const server = fakeServer({ [PROFILE]: user, [LIST]: [project()], [SAVE]: { _id: "p2" } });
    const { result, showToast } = await open();
    await act(() => result.current.handleCreateProject("ONE"));
    expect(server.to("POST", "/api/v1/code/save")).toHaveLength(0);
    expect(showToast).toHaveBeenCalledWith(expect.stringContaining("already exists"), "error");
    await act(() => result.current.handleCreateProject("Two"));
    expect([result.current.projectId, result.current.projectName]).toEqual(["p2", "Two"]);
  });
});
