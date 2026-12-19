import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import { fakeServer, pass } from "../../test/server";
import type { LocalProject } from "../../lib/indexedDB";
import { isContestActive } from "../../lib/contestLock";
import ContestWorkspace from "./ContestWorkspace";

const { local } = vi.hoisted(() => ({ local: new Map<string, unknown>() }));
vi.mock("../../lib/indexedDB", () => ({
  getLocalProject: async (id: string) => local.get(id),
  saveLocalProject: async () => {},
}));
// Monaco doesn't run here: an editor of one box
vi.mock("../editor/Workbench", () => ({
  default: ({ code, onChange, toolbar }: { code: { html: string }; onChange: (code: object) => void; toolbar: ReactNode }) => (
    <div>
      {toolbar}
      <textarea aria-label="HTML" value={code.html} onChange={(e) => onChange({ ...code, html: e.target.value })} />
    </div>
  ),
}));

const ID = "64b0000000000000000ab12c";
const ENTRY = "/api/v1/contest/submissions";
const project = { _id: "p1", name: "Cup · contest b12c", html: "<p>start</p>", css: "c", js: "j", updatedAt: "2026-02-01T00:00:00.000Z" };
const routes = {
  "GET /api/v1/user/profile": { id: "u1" },
  "GET /api/v1/code/p1": project,
  [`GET /api/v1/contest/${ID}/question`]: { imageUrl: "", html: "", css: "", js: "" },
  "POST /api/v1/contest/activity/p1": () => ({ status: 204 }),
  "POST /api/v1/contest/strikes/p1": { warningCount: 1 },
  "POST /api/v1/code/save": { _id: "p1" },
  [`POST ${ENTRY}`]: {},
};

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(Math, "random").mockReturnValue(0.5); // retries wait exactly 1, 2, 4... s
  Object.defineProperty(document, "fullscreenElement", { configurable: true, get: () => document.documentElement });
  document.exitFullscreen = async () => {};
  local.clear();
});

async function enter({ minutes = 30, linked = "p1" as string | null, strikes = 0 } = {}) {
  const onFinished = vi.fn();
  const contest = {
    _id: ID,
    title: "Cup",
    endTime: new Date(Date.now() + minutes * 60_000).toISOString(),
    maxStrikes: 3,
    allowExternalFiles: false,
  };
  const view = render(
    <ContestWorkspace contest={contest} projectId={linked} clockOffsetMs={0} initialStrikes={strikes} onFinished={onFinished} />,
  );
  await pass(0);
  return { onFinished, ...view };
}
const type = (html: string) => fireEvent.change(screen.getByLabelText("HTML"), { target: { value: html } });
async function submit() {
  fireEvent.click(screen.getByRole("button", { name: "Submit" }));
  const buttons = screen.getAllByRole("button", { name: "Submit" });
  await act(async () => fireEvent.click(buttons.find((b) => b.closest("[role=dialog], .fixed"))!));
  await pass(0);
}

describe("submitting", () => {
  it("sends the code as it is now, and finishes", async () => {
    const server = fakeServer(routes);
    const { onFinished } = await enter();
    type("<p>mine</p>");
    await submit();
    expect(server.to("POST", ENTRY).map((c) => c.body)).toEqual([
      { contestId: ID, projectId: "p1", html: "<p>mine</p>", css: "c", js: "j" },
    ]);
    expect(onFinished.mock.calls).toEqual([["submitted"]]);
  });

  it("a busy server is tried again, waiting longer each time, with the same entry", async () => {
    let left = 3;
    const server = fakeServer({ ...routes, [`POST ${ENTRY}`]: () => ({ status: left-- > 0 ? 503 : 200 }) });
    const { onFinished } = await enter();
    await submit();
    expect(screen.getByText(/The server is busy/)).toBeTruthy();
    await pass(7_000);
    const sent = server.to("POST", ENTRY);
    expect(sent.map((c) => c.at - sent[0].at)).toEqual([0, 1_000, 3_000, 7_000]);
    expect(new Set(sent.map((c) => JSON.stringify(c.body))).size).toBe(1);
    expect(onFinished.mock.calls).toEqual([["submitted"]]);
  });

  it("gives up before the server's grace period ends, and says the saved code counts", async () => {
    const server = fakeServer({ ...routes, [`POST ${ENTRY}`]: () => ({ status: 503 }) });
    const { onFinished } = await enter();
    await submit();
    await pass(120_000);
    const sent = server.to("POST", ENTRY);
    expect(sent.at(-1)!.at - sent[0].at).toBeLessThanOrEqual(105_000);
    expect(onFinished.mock.calls).toEqual([["failed", expect.stringContaining("Your last saved code will be submitted for you")]]);
  });

  it("a refusal is final", async () => {
    const server = fakeServer({ ...routes, [`POST ${ENTRY}`]: () => ({ status: 403, body: { message: "The contest is over" } }) });
    const { onFinished } = await enter();
    await submit();
    await pass(60_000);
    expect(server.to("POST", ENTRY)).toHaveLength(1);
    expect(onFinished.mock.calls).toEqual([["failed", expect.stringContaining("The contest is over.")]]);
  });

  it("time-up submits by itself, spread over 5 s", async () => {
    const server = fakeServer(routes);
    const { onFinished } = await enter({ minutes: 1 });
    type("<p>late</p>");
    await pass(60_000);
    expect(server.to("POST", ENTRY)).toHaveLength(0);
    await pass(2_500);
    expect(server.to("POST", ENTRY).map((c) => c.body!.html)).toEqual(["<p>late</p>"]);
    expect(onFinished.mock.calls).toEqual([["time"]]);
  });

  it("coming back after the last strike submits at once", async () => {
    const server = fakeServer(routes);
    const { onFinished } = await enter({ strikes: 3 });
    await pass(0);
    expect(server.to("POST", ENTRY)).toHaveLength(1);
    expect(onFinished.mock.calls).toEqual([["strikes"]]);
  });
});

describe("entering", () => {
  it("creates and links the contest project the first time", async () => {
    const server = fakeServer({ ...routes, [`PUT /api/v1/contest/${ID}/project`]: { projectId: "p1" } });
    await enter({ linked: null });
    expect(server.to("POST", "/api/v1/code/save")[0].body!.name).toBe("Cup · contest b12c");
    expect(server.to("PUT", `/api/v1/contest/${ID}/project`)[0].body).toEqual({ projectId: "p1" });
    expect((screen.getByLabelText("HTML") as HTMLTextAreaElement).value).toBe("<p>start</p>");
  });

  it("a newer copy in this browser wins", async () => {
    const copy: LocalProject = {
      id: "p1",
      userId: "u1",
      name: "x",
      html: "<p>newer</p>",
      css: "",
      js: "",
      updatedAt: "2026-03-01T00:00:00.000Z",
      isSynced: true,
    };
    local.set("p1", copy);
    fakeServer(routes);
    await enter();
    expect((screen.getByLabelText("HTML") as HTMLTextAreaElement).value).toBe("<p>newer</p>");
  });

  it("a server still waking up is tried again", async () => {
    let asked = 0;
    fakeServer({ ...routes, "GET /api/v1/code/p1": () => (++asked < 3 ? { status: 502 } : { body: project }) });
    const { onFinished } = await enter();
    expect(screen.getByText(/Starting the contest server/)).toBeTruthy();
    await pass(10_000);
    expect(screen.getByLabelText("HTML")).toBeTruthy();
    expect(onFinished).not.toHaveBeenCalled();
  });

  it("a contest that can't be entered says why, at once", async () => {
    const server = fakeServer({
      ...routes,
      [`GET /api/v1/contest/${ID}/question`]: () => ({ status: 403, body: { message: "The contest has ended" } }),
    });
    const { onFinished } = await enter();
    await pass(60_000);
    expect(onFinished.mock.calls).toEqual([["failed", "The contest has ended"]]);
    expect(server.to("GET", "/api/v1/user/profile")).toHaveLength(1);
  });

  it("the site's navigation is off during the contest, and Back stays on it", async () => {
    fakeServer(routes);
    const { unmount } = await enter();
    expect(isContestActive()).toBe(true);
    act(() => void window.dispatchEvent(new PopStateEvent("popstate")));
    expect(screen.getByText(/You can't leave during the contest/)).toBeTruthy();
    unmount();
    expect(isContestActive()).toBe(false);
  });
});
