import crypto from "node:crypto";
import sharp from "sharp";
import { formatCents } from "@/utils/money";
import config from "../config";
import { clock } from "../clock/service";
import { calendarDate } from "../utils/calendar-date";
import { CheckImageSide } from "./enum";

// The invented bank (D51) and the invented payer (searched on the web
// 2026-12-19, D63). Neither is a real company.
export const SAMPLE_BANK = "Osterfell Bank";
export const SAMPLE_PAYER = "Thornquell Supply Co.";
export const SAMPLE_WATERMARK = "SAMPLE · VOID · NOT A REAL CHECK";
export const SAMPLE_ENDORSEMENT = "For mobile deposit only at Stallion Crest";
// The name SVG drawings carry, not an address: nothing is asked of it.
const SVG_NAMESPACE = "http://www.w3.org/2000/svg";
const FOOTER = "Student project. Not a real financial institution.";

const WIDTH = 1200;
const HEIGHT = 540;
const FONT = "DejaVu Sans, Helvetica, Arial, sans-serif";
const ONES = ["", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen"];
const TENS = ["", "", "twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"];

export interface ISampleCheck {
  name: string;
  amountCents: number;
}

// The sample check a member deposits (D63): drawn here from our own SVG for
// the signed-in member, never a file in public/. PNG.
class SampleCheck {
  public async png(side: CheckImageSide, check: ISampleCheck): Promise<Buffer> {
    const svg = side === CheckImageSide.Front ? this.front(check) : this.back(check);
    return sharp(Buffer.from(svg)).png().toBuffer();
  }

  // "One thousand two hundred and 00/100".
  public inWords(amountCents: number): string {
    const dollars = Math.floor(amountCents / 100);
    const cents = String(amountCents % 100).padStart(2, "0");
    const words = dollars === 0 ? "zero" : this.words(dollars);
    return `${words[0].toUpperCase()}${words.slice(1)} and ${cents}/100`;
  }

  private words(n: number): string {
    const parts: string[] = [];
    const thousands = Math.floor(n / 1000);
    const rest = n % 1000;
    if (thousands) parts.push(`${this.hundreds(thousands)} thousand`);
    if (rest) parts.push(this.hundreds(rest));
    return parts.join(" ");
  }

  private hundreds(n: number): string {
    const parts: string[] = [];
    if (n >= 100) parts.push(`${ONES[Math.floor(n / 100)]} hundred`);
    const rest = n % 100;
    if (rest >= 20) parts.push(`${TENS[Math.floor(rest / 10)]}${rest % 10 ? `-${ONES[rest % 10]}` : ""}`);
    else if (rest) parts.push(ONES[rest]);
    return parts.join(" ");
  }

  private front({ name, amountCents }: ISampleCheck): string {
    const number = String(crypto.randomInt(1001, 9999));
    const today = calendarDate.of(clock.now());
    const [year, month, day] = calendarDate.addDays(today, -crypto.randomInt(0, 10)).split("-");
    const account = Array.from({ length: 10 }, () => crypto.randomInt(0, 10)).join("");
    const routing = config.demo.sampleCheckRoutingNumber;
    return `<svg xmlns="${SVG_NAMESPACE}" width="${WIDTH}" height="${HEIGHT}" viewBox="0 0 ${WIDTH} ${HEIGHT}">
  <rect width="${WIDTH}" height="${HEIGHT}" fill="#eef4f1"/>
  <rect x="12" y="12" width="${WIDTH - 24}" height="${HEIGHT - 24}" fill="none" stroke="#2f5d50" stroke-width="3"/>
  <g font-family="${FONT}" fill="#1b2b26">
    <text x="48" y="72" font-size="30" font-weight="700">${this.escape(SAMPLE_PAYER)}</text>
    <text x="48" y="104" font-size="20">Accounts payable</text>
    <text x="${WIDTH - 48}" y="72" font-size="26" text-anchor="end">No. ${number}</text>
    <text x="${WIDTH - 340}" y="140" font-size="22">Date</text>
    <text x="${WIDTH - 270}" y="140" font-size="24">${month}/${day}/${year}</text>
    <line x1="${WIDTH - 280}" y1="148" x2="${WIDTH - 48}" y2="148" stroke="#1b2b26"/>
    <text x="48" y="212" font-size="18">PAY TO THE</text>
    <text x="48" y="234" font-size="18">ORDER OF</text>
    <text x="170" y="228" font-size="30">${this.escape(name)}</text>
    <line x1="160" y1="240" x2="${WIDTH - 300}" y2="240" stroke="#1b2b26"/>
    <rect x="${WIDTH - 270}" y="196" width="222" height="52" fill="#ffffff" stroke="#1b2b26" stroke-width="2"/>
    <text x="${WIDTH - 60}" y="232" font-size="28" text-anchor="end">${this.escape(formatCents(amountCents))}</text>
    <text x="48" y="300" font-size="24">${this.escape(this.inWords(amountCents))}</text>
    <line x1="48" y1="310" x2="${WIDTH - 180}" y2="310" stroke="#1b2b26"/>
    <text x="${WIDTH - 170}" y="304" font-size="20">DOLLARS</text>
    <text x="48" y="362" font-size="22" font-weight="700">${SAMPLE_BANK}</text>
    <text x="48" y="420" font-size="18">MEMO</text>
    <text x="120" y="420" font-size="20">Sample for mobile deposit</text>
    <line x1="110" y1="428" x2="560" y2="428" stroke="#1b2b26"/>
    <line x1="${WIDTH - 460}" y1="428" x2="${WIDTH - 48}" y2="428" stroke="#1b2b26"/>
    <text x="${WIDTH - 254}" y="452" font-size="16" text-anchor="middle">SAMPLE SIGNATURE</text>
    <text x="48" y="490" font-size="26" font-family="DejaVu Sans Mono, Courier New, monospace">: ${routing} :   ${account} ;   ${number}</text>
    <text x="${WIDTH - 48}" y="516" font-size="14" text-anchor="end">${FOOTER}</text>
  </g>
  ${this.watermark()}
</svg>`;
  }

  // Its own random number, as the front's check number: every file is
  // compared with every other for the duplicate warning, and a back that
  // was the same for all of a member's checks would match each time.
  private back({ name }: ISampleCheck): string {
    const number = String(crypto.randomInt(10_000_000, 99_999_999));
    return `<svg xmlns="${SVG_NAMESPACE}" width="${WIDTH}" height="${HEIGHT}" viewBox="0 0 ${WIDTH} ${HEIGHT}">
  <rect width="${WIDTH}" height="${HEIGHT}" fill="#f6f8f7"/>
  <rect x="12" y="12" width="${WIDTH - 24}" height="${HEIGHT - 24}" fill="none" stroke="#2f5d50" stroke-width="3"/>
  <g font-family="${FONT}" fill="#1b2b26">
    <text x="48" y="64" font-size="22" font-weight="700">ENDORSE HERE</text>
    <line x1="48" y1="128" x2="520" y2="128" stroke="#1b2b26"/>
    <text x="60" y="120" font-size="30" font-style="italic">${this.escape(name)}</text>
    <line x1="48" y1="178" x2="520" y2="178" stroke="#1b2b26"/>
    <text x="60" y="170" font-size="22">${SAMPLE_ENDORSEMENT}</text>
    <line x1="48" y1="228" x2="520" y2="228" stroke="#1b2b26"/>
    <text x="48" y="270" font-size="16">DO NOT WRITE, STAMP OR SIGN BELOW THIS LINE</text>
    <line x1="48" y1="280" x2="520" y2="280" stroke="#1b2b26" stroke-width="2"/>
    <text x="48" y="516" font-size="14">Sample back no. ${number}</text>
    <text x="${WIDTH - 48}" y="516" font-size="14" text-anchor="end">${FOOTER}</text>
  </g>
  ${this.watermark()}
</svg>`;
  }

  // Large, diagonal and across the whole check.
  private watermark(): string {
    return `<text x="${WIDTH / 2}" y="${HEIGHT / 2 + 20}" font-family="${FONT}" font-size="64" font-weight="700" fill="#b3261e" fill-opacity="0.35" text-anchor="middle" transform="rotate(-20 ${WIDTH / 2} ${HEIGHT / 2})">${SAMPLE_WATERMARK}</text>`;
  }

  private escape(text: string): string {
    return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");
  }
}

export const sampleCheck = new SampleCheck();
