export const maxBytes = 12 * 1024 * 1024;
export const maxParts = 16;
export const mimes = {
  png: "image/png",
  jpg: "image/jpeg",
  webp: "image/webp",
  doc: "application/msword",
  pdf: "application/pdf",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
};
export function detect(bytes) {
  const starts = (...part) => part.every((byte, i) => bytes[i] === byte);
  if (starts(137, 80, 78, 71, 13, 10, 26, 10)) return "png";
  if (starts(255, 216, 255)) return "jpg";
  if (starts(82, 73, 70, 70) && String.fromCharCode(...bytes.slice(8, 12)) === "WEBP") return "webp";
  if (starts(37, 80, 68, 70, 45)) return "pdf";
  if (starts(208, 207, 17, 224, 161, 177, 26, 225)) return "doc";
  if (starts(80, 75, 3, 4)) return "docx";
}
