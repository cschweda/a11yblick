import type { H3Event } from "h3";
import { fail } from "./http";

export function sendHomePicture(event: H3Event, jpeg: Buffer | null) {
  if (!jpeg) return fail(404, "Not found.");
  setResponseHeader(event, "content-type", "image/jpeg");
  setResponseHeader(event, "cache-control", "private, no-store");
  return jpeg;
}
