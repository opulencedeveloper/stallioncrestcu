import crypto from "node:crypto";
import { Readable } from "node:stream";
import mongoose from "mongoose";
import sharp from "sharp";
import config from "../config";
import { CheckImageType } from "./enum";

const BUCKET = "check_images";
const JPEG = [0xff, 0xd8, 0xff];
const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

export class ImageRefused extends Error {
  constructor(
    public readonly status: number,
    public readonly reason: "too_large" | "empty" | "not_an_image" | "too_many_pixels" | "unreadable",
    message: string,
  ) {
    super(message);
  }
}

const TOO_LARGE = "That photo is over 2 MB. Take it again a little further away, or choose a smaller file.";
const NOT_IMAGE = "That file isn't a photo we can use. Choose a JPEG or PNG picture of the check.";

// Reading, checking, cleaning and storing check images (D63, §9). The
// bytes decide what a file is, never its name or Content-Type.
class CheckImageStore {
  // The body as a stream with a cap: over 2 MB is refused (413) as soon as
  // the count passes it, before the rest is read.
  public async readCapped(body: ReadableStream<Uint8Array> | null, declaredLength: string | null): Promise<Buffer> {
    const max = config.checkDeposits.maxImageBytes;
    if (declaredLength !== null && Number(declaredLength) > max) throw new ImageRefused(413, "too_large", TOO_LARGE);
    if (!body) throw new ImageRefused(400, "empty", "Add a photo of the check.");
    const reader = body.getReader();
    const chunks: Uint8Array[] = [];
    let total = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > max) {
        await reader.cancel().catch(() => undefined);
        throw new ImageRefused(413, "too_large", TOO_LARGE);
      }
      chunks.push(value);
    }
    if (!total) throw new ImageRefused(400, "empty", "That file is empty. Add a photo of the check.");
    return Buffer.concat(chunks, total);
  }

  public typeOf(bytes: Buffer): CheckImageType | null {
    const starts = (magic: number[]) => bytes.length >= magic.length && magic.every((byte, index) => bytes[index] === byte);
    if (starts(JPEG)) return CheckImageType.Jpeg;
    if (starts(PNG)) return CheckImageType.Png;
    return null;
  }

  // JPEG or PNG by the bytes, at most 4000 px a side (read from the header
  // before anything is decoded) and 16 million pixels; turned the right way
  // up, then re-encoded as JPEG, which keeps no EXIF, GPS or other metadata.
  public async clean(bytes: Buffer): Promise<{ jpeg: Buffer; width: number; height: number; sha256: string }> {
    const type = this.typeOf(bytes);
    if (!type) throw new ImageRefused(415, "not_an_image", NOT_IMAGE);
    const { maxImageSide, maxImagePixels } = config.checkDeposits;
    const options = { limitInputPixels: maxImagePixels, failOn: "error" as const };
    let header: Awaited<ReturnType<ReturnType<typeof sharp>["metadata"]>>;
    try {
      // The header only, nothing decoded: read without the pixel limit so a
      // bomb is refused by the size check below, as too many pixels.
      header = await sharp(bytes, { ...options, limitInputPixels: false }).metadata();
    } catch {
      throw new ImageRefused(422, "unreadable", "We couldn't read that photo. Take it again.");
    }
    if (header.format !== type) throw new ImageRefused(415, "not_an_image", NOT_IMAGE);
    const [width, height] = [header.width ?? 0, header.height ?? 0];
    if (!width || !height) throw new ImageRefused(422, "unreadable", "We couldn't read that photo. Take it again.");
    if (width > maxImageSide || height > maxImageSide || width * height > maxImagePixels) {
      throw new ImageRefused(413, "too_many_pixels", `That photo is larger than ${maxImageSide} pixels on a side. Choose a smaller one.`);
    }
    try {
      const { data, info } = await sharp(bytes, options).rotate().jpeg({ quality: 85, mozjpeg: true }).toBuffer({ resolveWithObject: true });
      return { jpeg: data, width: info.width, height: info.height, sha256: crypto.createHash("sha256").update(bytes).digest("hex") };
    } catch {
      throw new ImageRefused(422, "unreadable", "We couldn't read that photo. Take it again.");
    }
  }

  // `deleteAfter` goes with the file too, so a file whose record was never
  // written is still deleted on time (check-images).
  public async save(jpeg: Buffer, deleteAfter: Date): Promise<mongoose.Types.ObjectId> {
    const upload = this.bucket().openUploadStream("check.jpg", { metadata: { contentType: "image/jpeg", deleteAfter } });
    await new Promise<void>((resolve, reject) => {
      Readable.from(jpeg).pipe(upload).on("error", reject).on("finish", () => resolve());
    });
    return upload.id as mongoose.Types.ObjectId;
  }

  public async read(fileId: mongoose.Types.ObjectId): Promise<Buffer | null> {
    const chunks: Buffer[] = [];
    try {
      for await (const chunk of this.bucket().openDownloadStream(fileId)) chunks.push(chunk as Buffer);
    } catch {
      return null;
    }
    return Buffer.concat(chunks);
  }

  // Gone already is fine: deleting is the goal.
  public async remove(fileId: mongoose.Types.ObjectId): Promise<void> {
    try {
      await this.bucket().delete(fileId);
    } catch (error) {
      if (!/not found|FileNotFound/i.test(String((error as Error).message))) throw error;
    }
  }

  // Files past their date with no record naming them.
  public async orphans(now: Date): Promise<mongoose.Types.ObjectId[]> {
    const files = await mongoose.connection.db!.collection(`${BUCKET}.files`).find({ "metadata.deleteAfter": { $lte: now } }, { projection: { _id: 1 } }).toArray();
    if (!files.length) return [];
    const named = await mongoose.connection.db!.collection(BUCKET).find({ fileId: { $in: files.map(({ _id }) => _id) } }, { projection: { fileId: 1 } }).toArray();
    const kept = new Set(named.map(({ fileId }) => String(fileId)));
    return files.filter(({ _id }) => !kept.has(String(_id))).map(({ _id }) => _id as mongoose.Types.ObjectId);
  }

  public async exists(fileId: mongoose.Types.ObjectId): Promise<boolean> {
    return Boolean(await mongoose.connection.db!.collection(`${BUCKET}.files`).findOne({ _id: fileId }, { projection: { _id: 1 } }));
  }

  private bucket() {
    return new mongoose.mongo.GridFSBucket(mongoose.connection.db!, { bucketName: BUCKET });
  }
}

export const checkImageStore = new CheckImageStore();
