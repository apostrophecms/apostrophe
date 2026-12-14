import aposResponse from "../lib/aposResponse.js";
import { logError } from "../lib/log.js";

export async function ALL({ request }) {
  try {
    return await aposResponse(request);
  } catch (e) {
    // Never echo the message to the visitor, see `aposResponse`
    logError(e);
    return new Response('Server error', { status: 500 });
  }
};
