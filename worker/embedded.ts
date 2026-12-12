// Entry point for `npm run deploy:embedded`: same Worker, but the built app is bundled into the script
// (worker/generated/static.ts) instead of uploaded as Workers static assets.
import worker from "./index";
import { files } from "./generated/static";

const decoded = new Map<string, [string, Uint8Array]>();
const get = (path: string) => {
  if (!(path in files)) return undefined;
  let hit = decoded.get(path);
  if (!hit) {
    const [type, b64] = files[path];
    hit = [type, Uint8Array.from(atob(b64), (ch) => ch.charCodeAt(0))];
    decoded.set(path, hit);
  }
  return hit;
};

const assets = {
  async fetch(input: RequestInfo | URL): Promise<Response> {
    const url = new URL(input instanceof Request ? input.url : String(input));
    // Unknown paths fall back to index.html so client-side routes (/admin, /lesson/…) work.
    const path = url.pathname === "/" ? "/index.html" : url.pathname;
    const hit = get(path) ?? get("/index.html")!;
    const isHashed = path.startsWith("/assets/");
    return new Response(hit[1], {
      headers: {
        "Content-Type": hit[0],
        "Cache-Control": isHashed ? "public, max-age=31536000, immutable" : "no-cache",
      },
    });
  },
} as unknown as Fetcher;

export default {
  fetch(req: Request, env: Record<string, unknown>, ctx: ExecutionContext) {
    return worker.fetch(req, { ...env, ASSETS: assets } as never, ctx);
  },
};
