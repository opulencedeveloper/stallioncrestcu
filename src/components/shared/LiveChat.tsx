import { headers } from "next/headers";
import Script from "next/script";
import { bottomNavHeightPx, breakpointTokens, siteNoticeHeightPx } from "@/theme/tokens";

// The Smartsupp live chat. It runs on the public pages, the member sign-in
// pages and the member pages, but not in the staff console. Its loader is an
// inline script that carries the request's CSP nonce. With 'strict-dynamic'
// (src/proxy.ts), the scripts that the loader adds are trusted as well. The
// chat's other hosts are allowed in pageCsp.
// The key is public: the loader sends it to every visitor's browser.
const SMARTSUPP_KEY = "c7649da7a16668e09a9c5d18a3d5f428f0a2038a"; // gitleaks:allow

// The bubble sits above the footer line, which nothing may cover (SAFE-001),
// and on a phone also above the member pages' bottom navigation. The loader
// runs once per visit, so phones keep that room on public pages too.
const GAP_PX = 16;
const PHONE_QUERY = `(max-width: ${breakpointTokens.md - 0.05}px)`;

const loader = `
var _smartsupp = _smartsupp || {};
_smartsupp.key = '${SMARTSUPP_KEY}';
_smartsupp.offsetY = ${siteNoticeHeightPx + GAP_PX} + (window.matchMedia('${PHONE_QUERY}').matches ? ${bottomNavHeightPx} : 0);
window.smartsupp||(function(d) {
  var s,c,o=smartsupp=function(){ o._.push(arguments)};o._=[];
  s=d.getElementsByTagName('script')[0];c=d.createElement('script');
  c.type='text/javascript';c.charset='utf-8';c.async=true;
  c.src='https://www.smartsuppchat.com/loader.js?';s.parentNode.insertBefore(c,s);
})(document);
`;

export default async function LiveChat() {
  const nonce = (await headers()).get("x-nonce") ?? undefined;
  return (
    <>
      <Script id="smartsupp-live-chat" strategy="afterInteractive" nonce={nonce}>
        {loader}
      </Script>
      <noscript>
        Powered by <a href="https://www.smartsupp.com" target="_blank" rel="noreferrer">Smartsupp</a>
      </noscript>
    </>
  );
}
