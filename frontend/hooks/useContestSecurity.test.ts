import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeServer, pass } from "../test/server";
import { useContestSecurity } from "./useContestSecurity";

const STRIKES = "/api/v1/contest/strikes/p1";
let fullscreen: Element | null;

beforeEach(() => {
  vi.useFakeTimers();
  fullscreen = document.documentElement;
  Object.defineProperty(document, "fullscreenElement", { configurable: true, get: () => fullscreen });
});

function start(maxWarnings = 3) {
  const onLogout = vi.fn();
  const setShowWarningModal = vi.fn();
  const { result } = renderHook(() =>
    useContestSecurity({
      contestStarted: true,
      maxWarnings,
      onLogout,
      showWarningModal: false,
      setShowWarningModal,
      userId: "u1",
      projectId: "p1",
    }),
  );
  return { result, onLogout, setShowWarningModal };
}
const leaveWindow = async () => {
  act(() => void window.dispatchEvent(new Event("blur")));
  await pass(150);
};
const setFullscreen = (on: boolean) => {
  fullscreen = on ? document.documentElement : null;
  act(() => void document.dispatchEvent(new Event("fullscreenchange")));
};

describe("strikes", () => {
  it("leaving the window is a strike: recorded on the server, with a warning", async () => {
    const server = fakeServer({ [`POST ${STRIKES}`]: { warningCount: 1 } });
    const { result, onLogout, setShowWarningModal } = start();
    await leaveWindow();
    expect(result.current.strikeCount).toBe(1);
    expect(server.to("POST", STRIKES)).toHaveLength(1);
    expect(setShowWarningModal).toHaveBeenCalledWith(true);
    expect(onLogout).not.toHaveBeenCalled();
  });

  it("one departure that fires several events is one strike", async () => {
    fakeServer({ [`POST ${STRIKES}`]: { warningCount: 1 } });
    const { result } = start();
    act(() => {
      window.dispatchEvent(new KeyboardEvent("keydown"));
      document.dispatchEvent(new KeyboardEvent("keydown", { key: "F12" }));
      document.dispatchEvent(new KeyboardEvent("keydown", { key: "F12" }));
      window.dispatchEvent(new Event("blur"));
    });
    await pass(150);
    expect(result.current.strikeCount).toBe(1);
  });

  it("the last strike ends the contest, once", async () => {
    let count = 0;
    fakeServer({ [`POST ${STRIKES}`]: () => ({ body: { warningCount: ++count } }) });
    const { result, onLogout } = start(2);
    await leaveWindow();
    await pass(1100);
    await leaveWindow();
    await pass(1100);
    expect(result.current.strikeCount).toBe(2);
    expect(onLogout).toHaveBeenCalledTimes(1);
  });

  it("the server's higher count wins, and can end the contest", async () => {
    fakeServer({ [`POST ${STRIKES}`]: { warningCount: 3 } });
    const { result, onLogout } = start(3);
    await leaveWindow();
    expect(result.current.strikeCount).toBe(3);
    expect(onLogout).toHaveBeenCalledTimes(1);
  });

  it("still counts when the server can't be reached", async () => {
    fakeServer({});
    const { result } = start();
    await leaveWindow();
    expect(result.current.strikeCount).toBe(1);
  });

  it("the browser's own dialog, announced beforehand, is not a strike", async () => {
    fakeServer({ [`POST ${STRIKES}`]: { warningCount: 1 } });
    const { result } = start();
    act(() => result.current.setIgnoreNextBlur(true));
    await leaveWindow();
    expect(result.current.strikeCount).toBe(0);
    await leaveWindow();
    expect(result.current.strikeCount).toBe(1);
  });

  it("a link click is taken from the preview only", async () => {
    fakeServer({ [`POST ${STRIKES}`]: { warningCount: 1 } });
    const { result } = start();
    act(() => void window.dispatchEvent(new MessageEvent("message", { data: { type: "PREVIEW_LINK_CLICK" }, source: window })));
    expect(result.current.strikeCount).toBe(0);
    const frame = document.body.appendChild(document.createElement("iframe"));
    act(
      () => void window.dispatchEvent(new MessageEvent("message", { data: { type: "PREVIEW_LINK_CLICK" }, source: frame.contentWindow })),
    );
    expect(result.current.strikeCount).toBe(1);
    frame.remove();
  });
});

describe("full screen", () => {
  it("out of it for 10 seconds is a strike", async () => {
    fakeServer({ [`POST ${STRIKES}`]: { warningCount: 1 } });
    const { result } = start();
    setFullscreen(false);
    expect(result.current.returnDeadline).toBe(Date.now() + 10_000);
    await pass(9_900);
    expect(result.current.strikeCount).toBe(0);
    await pass(200);
    expect(result.current.strikeCount).toBe(1);
    expect(result.current.returnDeadline).toBeNull();
  });

  it("returning in time is not", async () => {
    fakeServer({});
    const { result } = start();
    setFullscreen(false);
    await pass(5_000);
    setFullscreen(true);
    await pass(20_000);
    expect(result.current.strikeCount).toBe(0);
    expect(result.current.returnDeadline).toBeNull();
  });

  it("nothing counts once the student is submitting", async () => {
    fakeServer({});
    const { result } = start();
    result.current.isQuittingRef.current = true;
    setFullscreen(false);
    await leaveWindow();
    await pass(20_000);
    expect(result.current.strikeCount).toBe(0);
  });
});
