import { expect, it } from "vitest";
import { fakeServer } from "../test/server";
import { ApiError, isTemporary, lastingReason, reasonOf, request } from "./api";

const failure = async (status: number, body?: unknown) => {
  fakeServer({ "GET /api/v1/x": () => ({ status, body }) });
  return request("/x", { fallback: "Could not load it" }).catch((err: unknown) => err);
};

it("shows the server's reason", async () => {
  const err = await failure(409, { message: "This contest has ended", code: "CONFLICT" });
  expect(err).toBeInstanceOf(ApiError);
  expect([reasonOf(err), (err as ApiError).code]).toEqual(["This contest has ended", "CONFLICT"]);
});

it("a failure on our side comes with a short reference for the logs", async () => {
  const err = await failure(500, { message: "Something went wrong on our side. Please try again.", requestId: "1a2b3c4d-5e6f-7a8b" });
  expect(reasonOf(err)).toBe("Something went wrong on our side. Please try again. (Reference: 1a2b3c4d)");
});

it("without a message: the first problem listed, or what was being done", async () => {
  expect(reasonOf(await failure(400, { errors: [{ message: "Title is required" }] }))).toBe("Title is required");
  expect(reasonOf(await failure(502))).toBe("Could not load it (502)");
});

it("no answer is about the connection, and worth another go", async () => {
  fakeServer({});
  const err = await request("/x").catch((e: unknown) => e);
  expect([reasonOf(err), isTemporary(err)]).toEqual(["Couldn't reach the server. Check your connection and try again.", true]);
});

it("only what the user must fix is a lasting reason", async () => {
  expect(lastingReason(await failure(413, { message: "Too big" }))).toBe("Too big");
  for (const status of [409, 429, 503]) expect(lastingReason(await failure(status))).toBeUndefined();
});
