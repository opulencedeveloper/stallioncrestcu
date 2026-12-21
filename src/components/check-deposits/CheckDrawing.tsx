import { drawnCheckContent as t } from "@/resources/check-deposits";
import { CheckDrawingProps } from "@/types/check-deposit";
import { amountInWords } from "@/utils/check-words";
import { CheckSide } from "@/utils/enum";
import { formatCents } from "@/utils/money";

const [WIDTH, HEIGHT] = [1200, 540];
const [INK, FRAME] = ["#1b2b26", "#2f5d50"];
const FONT = "Roboto Flex Variable, Roboto, Helvetica, Arial, sans-serif";
// A long name is squeezed to fit its line, never cut off.
const fitted = (text: string, fontSize: number, width: number) => (text.length * fontSize * 0.56 > width ? { textLength: width, lengthAdjust: "spacingAndGlyphs" as const } : {});

// One side of a check, drawn in the page from its record (D101): the same
// drawing for the member and the reviewer, never an image file. CheckText
// says every value in words.
export default function CheckDrawing({ check, side, label }: CheckDrawingProps) {
  const [year, month, day] = check.writtenOn.split("-");
  const line = (x1: number, y: number, x2: number) => <line x1={x1} y1={y} x2={x2} y2={y} stroke={INK} />;
  return (
    <svg role="img" aria-label={label} viewBox={`0 0 ${WIDTH} ${HEIGHT}`} width="100%" fontFamily={FONT} fill={INK} data-testid={`check-${side}`} style={{ display: "block" }}>
      <rect width={WIDTH} height={HEIGHT} fill={side === CheckSide.Front ? "#eef4f1" : "#f6f8f7"} />
      <rect x={12} y={12} width={WIDTH - 24} height={HEIGHT - 24} fill="none" stroke={FRAME} strokeWidth={3} />
      {side === CheckSide.Front ? (
        <>
          <text x={48} y={72} fontSize={30} fontWeight={700}>{check.payer}</text>
          <text x={48} y={104} fontSize={20}>{t.payerLine}</text>
          <text x={WIDTH - 48} y={72} fontSize={26} textAnchor="end">{`${t.numberShort} ${check.number}`}</text>
          <text x={WIDTH - 340} y={140} fontSize={22}>{t.date}</text>
          <text x={WIDTH - 270} y={140} fontSize={24}>{`${month}/${day}/${year}`}</text>
          {line(WIDTH - 280, 148, WIDTH - 48)}
          <text x={48} y={212} fontSize={18}>{t.payTo}</text>
          <text x={48} y={234} fontSize={18}>{t.orderOf}</text>
          <text x={170} y={228} fontSize={30} {...fitted(check.payee, 30, 720)}>{check.payee}</text>
          {line(160, 240, WIDTH - 300)}
          <rect x={WIDTH - 270} y={196} width={222} height={52} fill="#ffffff" stroke={INK} strokeWidth={2} />
          <text x={WIDTH - 60} y={232} fontSize={28} textAnchor="end">{formatCents(check.amountCents)}</text>
          <text x={48} y={300} fontSize={24}>{amountInWords(check.amountCents)}</text>
          {line(48, 310, WIDTH - 180)}
          <text x={WIDTH - 170} y={304} fontSize={20}>{t.dollars}</text>
          <text x={48} y={362} fontSize={22} fontWeight={700}>{check.bankName}</text>
          <text x={48} y={420} fontSize={18}>{t.memo}</text>
          <text x={120} y={420} fontSize={20}>{t.memoText}</text>
          {line(110, 428, 560)}
          {line(WIDTH - 460, 428, WIDTH - 48)}
          <text x={WIDTH - 254} y={452} fontSize={16} textAnchor="middle">{t.signature}</text>
          <text x={48} y={490} fontSize={26} fontFamily="monospace" xmlSpace="preserve">{`: ${check.routingNumber} :   ${check.accountNumber} ;   ${check.number}`}</text>
        </>
      ) : (
        <>
          <text x={48} y={64} fontSize={22} fontWeight={700}>{t.endorseHere}</text>
          <text x={60} y={120} fontSize={30} fontStyle="italic" {...fitted(check.payee, 30, 1040)}>{check.payee}</text>
          {line(48, 128, 520)}
          <text x={60} y={170} fontSize={22}>{t.endorsement}</text>
          {line(48, 178, 520)}
          {line(48, 228, 520)}
          <text x={48} y={270} fontSize={16}>{t.belowLine}</text>
          {line(48, 280, 520)}
          <text x={48} y={516} fontSize={14}>{`${t.backNumberShort} ${check.backNumber}`}</text>
        </>
      )}
      <text x={WIDTH - 48} y={516} fontSize={14} textAnchor="end">{t.footer}</text>
    </svg>
  );
}
