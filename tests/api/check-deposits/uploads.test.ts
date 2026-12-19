import zlib from "node:zlib";
import mongoose from "mongoose";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import config from "@/lib/server/config";
import { CheckImage } from "@/lib/server/check-deposit/entity";
import { checkImageStore } from "@/lib/server/check-deposit/image";
import { RateLimitBucket } from "@/lib/server/utils/enum";
import { jpeg, memberImage, png, submitDeposit, upload } from "../../support/checks";
import { CookieJar } from "../../support/http";
import { createSignedInStaff, exhaust } from "../../support/security";
import { createPayer, freshRateLimits } from "../../support/transfers";

const MAX = config.checkDeposits.maxImageBytes;

// A PNG of exactly `size` bytes: a valid picture with a text chunk that
// fills the rest.
async function pngOfSize(size: number) {
  const base = await png(300, 200);
  const iend = base.subarray(base.length - 12);
  const body = base.subarray(0, base.length - 12);
  const dataLength = size - base.length - 12;
  const type = Buffer.from("tEXt");
  const data = Buffer.concat([Buffer.from("Comment\0"), Buffer.alloc(dataLength - 8, 0x61)]);
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(zlib.crc32(Buffer.concat([type, data])));
  const out = Buffer.concat([body, length, type, data, crc, iend]);
  expect(out.length).toBe(size);
  return out;
}

// A PNG whose header says 30,000 × 30,000 px with almost nothing in it: a
// decompression bomb, refused from the header before anything is decoded.
function bomb() {
  const chunk = (type: string, data: Buffer) => {
    const length = Buffer.alloc(4);
    length.writeUInt32BE(data.length);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(zlib.crc32(Buffer.concat([Buffer.from(type), data])));
    return Buffer.concat([length, Buffer.from(type), data, crc]);
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(30_000, 0);
  header.writeUInt32BE(30_000, 4);
  header.set([8, 2, 0, 0, 0], 8);
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk("IHDR", header), chunk("IDAT", zlib.deflateSync(Buffer.alloc(1000))), chunk("IEND", Buffer.alloc(0))]);
}

const storedOf = async (publicId: string) => {
  const image = (await CheckImage.findOne({ publicId }).lean())!;
  return { image, bytes: (await checkImageStore.read(image.fileId!))! };
};

describe("check images (MOV-013, D63, §9)", () => {
  it("refuses by the bytes, whatever the name or type says: GIF, WebP, HEIC, SVG, PDF, a text file called .jpg, and an empty file", async () => {
    const payer = await createPayer("Avery", "Sample");
    const gif = await sharp({ create: { width: 20, height: 20, channels: 3, background: "#fff" } }).gif().toBuffer();
    const webp = await sharp({ create: { width: 20, height: 20, channels: 3, background: "#fff" } }).webp().toBuffer();
    const heic = Buffer.concat([Buffer.from([0, 0, 0, 0x18]), Buffer.from("ftypheic"), Buffer.alloc(64)]);
    const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"/>');
    const pdf = Buffer.from("%PDF-1.4\n1 0 obj\n<<>>\nendobj\n%%EOF");
    const text = Buffer.from("this is not a photo of a check");
    for (const [name, bytes] of [["gif", gif], ["webp", webp], ["heic", heic], ["svg", svg], ["pdf", pdf], ["text called .jpg", text]] as const) {
      const answer = await upload(payer, "front", bytes, { headers: { "content-type": "image/jpeg", "x-file-name": "check.jpg" } });
      expect([answer.status, answer.reason], name).toEqual([415, "not_an_image"]);
    }
    const empty = await upload(payer, "front", Buffer.alloc(0));
    expect([empty.status, empty.reason]).toEqual([400, "empty"]);
    expect(await CheckImage.countDocuments()).toBe(0);
  });

  it("a PNG called .jpg is a PNG: accepted, and stored as a JPEG", async () => {
    const payer = await createPayer("Avery", "Sample");
    const answer = await upload(payer, "front", await png(800, 400), { headers: { "content-type": "image/jpeg" } });
    expect(answer.status).toBe(201);
    expect(answer.image).toMatchObject({ side: "front", width: 800, height: 400 });
    const { bytes } = await storedOf(answer.image!.id);
    expect((await sharp(bytes).metadata()).format).toBe("jpeg");
  });

  it("2 MB exactly is accepted, one byte more is refused with 413, with or without a Content-Length", async () => {
    const payer = await createPayer("Avery", "Sample");
    expect((await upload(payer, "front", await pngOfSize(MAX))).status).toBe(201);
    const over = await pngOfSize(MAX + 1);
    const declared = await upload(payer, "front", over, { headers: { "content-length": String(MAX + 1) } });
    expect([declared.status, declared.reason]).toEqual([413, "too_large"]);
    const streamed = await upload(payer, "front", over);
    expect([streamed.status, streamed.reason]).toEqual([413, "too_large"]);
    // A Content-Length that lies is no way round the cap.
    const lying = await upload(payer, "front", over, { headers: { "content-length": "100" } });
    expect([lying.status, lying.reason]).toEqual([413, "too_large"]);
  });

  it("4000 px is accepted, 4001 refused; a decompression bomb is refused from its header", async () => {
    const payer = await createPayer("Avery", "Sample");
    expect((await upload(payer, "front", await png(4000, 20))).status).toBe(201);
    expect((await upload(payer, "back", await png(20, 4000))).status).toBe(201);
    const wide = await upload(payer, "front", await png(4001, 20));
    expect([wide.status, wide.reason]).toEqual([413, "too_many_pixels"]);
    const tall = await upload(payer, "front", await png(20, 4001));
    expect([tall.status, tall.reason]).toEqual([413, "too_many_pixels"]);
    const bombed = await upload(payer, "front", bomb());
    expect([bombed.status, bombed.reason]).toEqual([413, "too_many_pixels"]);
  });

  it("GPS and every other EXIF field is gone from what is stored and served; a sideways photo is turned upright", async () => {
    const payer = await createPayer("Avery", "Sample");
    const withGps = await sharp(await jpeg(600, 300))
      .withExif({ IFD0: { Make: "Placeholder" }, IFD3: { GPSLatitudeRef: "N", GPSLatitude: "40/1 44/1 0/1", GPSLongitudeRef: "W", GPSLongitude: "73/1 59/1 0/1" } })
      .withMetadata({ orientation: 6 })
      .jpeg()
      .toBuffer();
    expect(await sharp(withGps).metadata()).toMatchObject({ orientation: 6, exif: expect.anything() });
    const answer = await upload(payer, "front", withGps);
    expect(answer.status).toBe(201);
    // Orientation 6: turned upright, so it is now 300 × 600.
    expect(answer.image).toMatchObject({ width: 300, height: 600 });
    const { bytes, image } = await storedOf(answer.image!.id);
    const stored = await sharp(bytes).metadata();
    expect([stored.exif, stored.icc, stored.xmp, stored.iptc, stored.orientation]).toEqual([undefined, undefined, undefined, undefined, undefined]);
    expect(bytes.includes(Buffer.from("Placeholder"))).toBe(false);
    expect(image.sha256).toMatch(/^[0-9a-f]{64}$/);
    // Served the same way, with its headers.
    const back = await upload(payer, "back", await jpeg());
    const { deposit } = await submitDeposit(payer, 100_00, { front: answer.image!.id, back: back.image!.id });
    const served = await memberImage(payer, deposit!.id, "front");
    expect(served.status).toBe(200);
    expect([served.res.headers.get("content-type"), served.res.headers.get("cache-control"), served.res.headers.get("x-content-type-options"), served.res.headers.get("content-disposition")]).toEqual([
      "image/jpeg",
      "no-store",
      "nosniff",
      'inline; filename="check-front.jpg"',
    ]);
    expect((await sharp(served.bytes).metadata()).exif).toBeUndefined();
  });

  it("either side first; the side must be front or back; signed out or with a staff token: 401; without CSRF: 403", async () => {
    const payer = await createPayer("Avery", "Sample");
    const back = await upload(payer, "back", await jpeg());
    const front = await upload(payer, "front", await jpeg(1000, 500));
    expect([back.status, front.status]).toEqual([201, 201]);
    expect((await submitDeposit(payer, 100_00, { front: front.image!.id, back: back.image!.id })).status).toBe(201);
    for (const side of ["", "left", "FRONT"]) expect((await upload(payer, side, await jpeg())).status, side).toBe(400);
    expect((await upload({ jar: new CookieJar() }, "front", await jpeg())).status).toBe(401);
    const staff = await createSignedInStaff();
    expect((await upload(staff, "front", await jpeg())).status).toBe(401);
    expect((await upload(payer, "front", await jpeg(), { csrf: "missing" })).status).toBe(403);
    expect((await upload(payer, "front", await jpeg(), { origin: "https://evil.example" })).status).toBe(403);
  });

  it("at most 20 uploads an hour per member, from any address; 429 per address too", async () => {
    const payer = await createPayer("Avery", "Sample");
    const small = await jpeg(100, 50);
    const statuses = [];
    for (let i = 0; i < 21; i++) statuses.push((await upload(payer, "front", small, { ip: `192.0.2.${i + 1}` })).status);
    expect(statuses).toEqual([...Array(20).fill(201), 429]);
    await freshRateLimits();
    await exhaust(RateLimitBucket.CheckUpload, "192.0.2.90");
    expect((await upload(payer, "front", small, { ip: "192.0.2.90" })).status).toBe(429);
  });

  it("nothing is kept of a refused file", async () => {
    const payer = await createPayer("Avery", "Sample");
    await upload(payer, "front", Buffer.from("GIF89a not really"));
    await upload(payer, "front", await png(4001, 10));
    expect(await CheckImage.countDocuments()).toBe(0);
    expect(await mongoose.connection.db!.collection("check_images.files").countDocuments()).toBe(0);
  });
});
