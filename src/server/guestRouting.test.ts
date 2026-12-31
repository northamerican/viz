import { test } from "node:test";
import assert from "node:assert/strict";
import { guestRewrite, isLoopbackAddress } from "./guestRouting";

test("loopback addresses", () => {
  for (const address of ["127.0.0.1", "::1", "::ffff:127.0.0.1"])
    assert.equal(isLoopbackAddress(address), true, address);
  for (const address of [
    "192.168.68.112",
    "::ffff:192.168.68.50",
    "fe80::1",
    undefined,
  ])
    assert.equal(isLoopbackAddress(address), false, String(address));
});

test("guests opening the app get the guest page", () => {
  assert.equal(guestRewrite("/", "192.168.68.50"), "/guest.html");
  assert.equal(
    guestRewrite("/index.html", "::ffff:192.168.68.50"),
    "/guest.html"
  );
});

test("any device asking for the host page (?host) gets the full app", () => {
  assert.equal(guestRewrite("/", "192.168.68.50", true), null);
  assert.equal(guestRewrite("/index.html", "::ffff:192.168.68.50", true), null);
});

test("the Mac gets the full app", () => {
  assert.equal(guestRewrite("/", "127.0.0.1"), null);
  assert.equal(guestRewrite("/index.html", "::1"), null);
});

test("everything else passes through for guests", () => {
  for (const path of [
    "/events",
    "/m3u8",
    "/_telefunc",
    "/src/main.ts",
    "/guest.html",
    "/hls/x/x0.ts",
  ])
    assert.equal(guestRewrite(path, "192.168.68.50"), null, path);
});
