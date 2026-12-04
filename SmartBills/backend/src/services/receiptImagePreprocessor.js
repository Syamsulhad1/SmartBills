const logger = require("../utils/logger");

// sharp bersifat opsional: bila binary native tidak tersedia di server,
// gambar tetap dikirim apa adanya agar fitur tidak mati total.
let sharp = null;
try {
    sharp = require("sharp");
} catch {
    sharp = null;
}

// 2048 px cukup untuk tulisan tangan kecil namun tetap ringan untuk diunggah.
const MAX_DIMENSION = 2048;
const JPEG_QUALITY = 85;

/**
 * Menyiapkan foto struk sebelum dikirim ke model vision:
 * - auto-rotate berdasarkan EXIF (foto kamera ponsel sering miring/terbalik),
 * - resize sisi terpanjang ke MAX_DIMENSION agar payload dan latensi wajar,
 * - normalisasi kontras untuk tulisan tangan yang pudar,
 * - encode ulang sebagai JPEG kualitas 85.
 *
 * Gagal memproses gambar tidak boleh menggagalkan pemindaian.
 */
const preprocessReceiptImage = async (imageBuffer, mimeType) => {
    if (!sharp) {
        return { buffer: imageBuffer, mimeType, preprocessed: false };
    }

    try {
        const buffer = await sharp(imageBuffer, { failOn: "none" })
            .rotate()
            .resize({
                width: MAX_DIMENSION,
                height: MAX_DIMENSION,
                fit: "inside",
                withoutEnlargement: true
            })
            .normalise()
            .jpeg({ quality: JPEG_QUALITY })
            .toBuffer();

        return { buffer, mimeType: "image/jpeg", preprocessed: true };
    } catch (error) {
        logger.warn("Gagal memproses awal gambar bukti; memakai gambar asli", {
            error: { message: error.message }
        });
        return { buffer: imageBuffer, mimeType, preprocessed: false };
    }
};

module.exports = {
    preprocessReceiptImage,
    MAX_DIMENSION,
    JPEG_QUALITY
};
