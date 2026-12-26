const { Router } = require("express");
const multer = require("multer");
const requireAuth = require("../middleware/requireAuth");

const router = Router();

// Verify actual file magic bytes rather than trusting the client-supplied Content-Type header.
function hasValidImageSignature(buffer, mimetype) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 12) return false;

  if (mimetype === "image/jpeg") {
    return buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  }
  if (mimetype === "image/png") {
    return (
      buffer[0] === 0x89 &&
      buffer[1] === 0x50 &&
      buffer[2] === 0x4e &&
      buffer[3] === 0x47 &&
      buffer[4] === 0x0d &&
      buffer[5] === 0x0a &&
      buffer[6] === 0x1a &&
      buffer[7] === 0x0a
    );
  }
  if (mimetype === "image/webp") {
    return (
      buffer.subarray(0, 4).toString("ascii") === "RIFF" &&
      buffer.subarray(8, 12).toString("ascii") === "WEBP"
    );
  }
  if (mimetype === "image/avif") {
    return (
      buffer.subarray(4, 8).toString("ascii") === "ftyp" &&
      ["avif", "avis", "mif1"].includes(buffer.subarray(8, 12).toString("ascii"))
    );
  }
  return false;
}

// Keep uploads in memory only long enough to forward them to the image host.
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 1 },
  fileFilter(req, file, callback) {
    const allowedTypes = [
      "image/jpeg",
      "image/png",
      "image/webp",
      "image/avif",
    ];
    if (!allowedTypes.includes(file.mimetype)) {
      const error = new Error("Use a JPG, PNG, WebP, or AVIF image.");
      error.status = 400;
      return callback(error);
    }
    return callback(null, true);
  },
});

router.post("/", requireAuth, upload.single("image"), async (req, res) => {
  const apiKey = process.env.IMGBB_API_KEY;

  if (!apiKey) {
    return res
      .status(503)
      .json({ message: "Image uploads are not configured yet." });
  }
  if (!req.file) {
    return res.status(400).json({ message: "Choose an image to upload." });
  }
  if (!hasValidImageSignature(req.file.buffer, req.file.mimetype)) {
    return res
      .status(400)
      .json({ message: "The uploaded file is not a valid JPG, PNG, WebP, or AVIF image." });
  }

  // ImgBB expects the image bytes as base64 in a form-encoded request.
  const form = new URLSearchParams();
  form.set("image", req.file.buffer.toString("base64"));
  const response = await fetch(
    `https://api.imgbb.com/1/upload?key=${encodeURIComponent(apiKey)}`,
    {
      method: "POST",
      body: form,
      signal: AbortSignal.timeout(10000),
    },
  );
  let result = null;
  try {
    result = await response.json();
  } catch {
    result = null;
  }

  if (!response.ok || !result?.success || !result.data?.url) {
    return res
      .status(502)
      .json({ message: "The image host could not upload this image." });
  }

  return res.status(201).json({ imageURL: result.data.url });
});

module.exports = router;
