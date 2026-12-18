import { PNG_1PX } from "./helpers.js";

// Real leading bytes of each accepted format (enough for signature sniffing).
export const JPEG_HEAD = Buffer.from("ffd8ffe000104a46494600010100000100010000", "hex");
export const WEBP_HEAD = Buffer.concat([Buffer.from("RIFF"), Buffer.from([0x24, 0, 0, 0]), Buffer.from("WEBPVP8 "), Buffer.alloc(20)]);
export const GIF_HEAD = Buffer.from("GIF89a\x01\x00\x01\x00\x00\x00\x00", "latin1");
export const HTML_AS_PNG = Buffer.from('<html><script>alert("x")</script></html>');
export { PNG_1PX };
