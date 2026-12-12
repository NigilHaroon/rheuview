// Cloudflare Turnstile captcha. The site key comes from /api/config; when the server has none configured,
// nothing renders and sign-in works without a captcha (e.g. local development).
import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from "react";
import { api } from "../api";

declare global {
  interface Window {
    turnstile?: {
      render: (el: HTMLElement, opts: Record<string, unknown>) => string;
      reset: (id?: string) => void;
      remove: (id: string) => void;
    };
  }
}

let configPromise: Promise<string | null> | null = null;
const siteKey = () =>
  (configPromise ??= api<{ turnstileSiteKey?: string | null }>("/api/config")
    .then((c) => c.turnstileSiteKey || null)
    .catch(() => null));

let scriptPromise: Promise<void> | null = null;
const loadScript = () =>
  (scriptPromise ??= new Promise<void>((resolve, reject) => {
    const s = document.createElement("script");
    s.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
    s.async = true;
    s.onload = () => resolve();
    s.onerror = () => {
      scriptPromise = null;
      reject(new Error("Could not load the captcha"));
    };
    document.head.appendChild(s);
  }));

export type CaptchaHandle = { reset: () => void };
type Props = { onToken: (token: string | null) => void; onRequired?: (required: boolean) => void; action?: string };

const Captcha = forwardRef<CaptchaHandle, Props>(function Captcha({ onToken, onRequired, action }, ref) {
  const box = useRef<HTMLDivElement>(null);
  const widget = useRef<string | null>(null);
  const [failed, setFailed] = useState(false);
  const cb = useRef({ onToken, onRequired });
  cb.current = { onToken, onRequired };

  useImperativeHandle(ref, () => ({
    reset: () => {
      cb.current.onToken(null);
      if (widget.current && window.turnstile) window.turnstile.reset(widget.current);
    },
  }));

  useEffect(() => {
    let cancelled = false;
    siteKey().then(async (key) => {
      cb.current.onRequired?.(!!key);
      if (!key || cancelled) return;
      try {
        await loadScript();
      } catch {
        if (!cancelled) setFailed(true);
        return;
      }
      if (cancelled || !box.current || !window.turnstile) return;
      widget.current = window.turnstile.render(box.current, {
        sitekey: key,
        action,
        callback: (t: string) => cb.current.onToken(t),
        "expired-callback": () => cb.current.onToken(null),
        "error-callback": () => cb.current.onToken(null),
      });
    });
    return () => {
      cancelled = true;
      if (widget.current && window.turnstile) window.turnstile.remove(widget.current);
      widget.current = null;
    };
  }, [action]);

  return (
    <div className="captcha">
      <div ref={box} />
      {failed && <div className="error">The captcha couldn't load. Check your connection and reload the page.</div>}
    </div>
  );
});

export default Captcha;
