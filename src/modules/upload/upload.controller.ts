import type { RequestHandler } from "express";

const IMGBB_UPLOAD_URL = "https://api.imgbb.com/1/upload";

// Accepts a base64 data URL for common web image formats.
const DATA_IMAGE_PATTERN =
  /^data:image\/(?:png|jpe?g|webp|gif);base64,([A-Za-z0-9+/]+=*)$/;

interface ImgBbResponse {
  success?: boolean;
  data?: {
    url?: string;
    display_url?: string;
  };
  error?: {
    message?: string;
  };
}

// POST /api/upload/avatar
// Uploads a compressed avatar image to imgBB and returns the hosted URL.
// Public because it is used on the registration page before an account exists.
export const uploadAvatar: RequestHandler = async (req, res) => {
  try {
    const apiKey = process.env.IMGBB_API_KEY;

    if (!apiKey) {
      res.status(503).json({
        success: false,
        message: "Image upload service is not configured.",
      });
      return;
    }

    const { image } = req.body as { image?: unknown };

    if (typeof image !== "string" || !image.trim()) {
      res.status(400).json({
        success: false,
        message: "Please provide an image to upload.",
      });
      return;
    }

    const match = DATA_IMAGE_PATTERN.exec(image.trim());

    if (!match) {
      res.status(400).json({
        success: false,
        message:
          "Please provide a valid image file (PNG, JPG, WEBP or GIF).",
      });
      return;
    }

    const base64Image = match[1];

    if (base64Image.length > 1_500_000) {
      res.status(413).json({
        success: false,
        message: "Image is too large. Please choose a smaller image.",
      });
      return;
    }

    const formData = new FormData();
    formData.append("key", apiKey);
    formData.append("image", base64Image);

    const imgbbResponse = await fetch(IMGBB_UPLOAD_URL, {
      method: "POST",
      body: formData,
    });

    const payload = (await imgbbResponse
      .json()
      .catch(() => null)) as ImgBbResponse | null;

    const hostedUrl = payload?.data?.url || payload?.data?.display_url;

    if (!imgbbResponse.ok || !payload?.success || !hostedUrl) {
      console.error(
        "imgBB upload failed:",
        payload?.error?.message || imgbbResponse.status,
      );

      res.status(502).json({
        success: false,
        message:
          payload?.error?.message ||
          "Image upload failed. Please try again.",
      });
      return;
    }

    res.status(200).json({
      success: true,
      message: "Avatar uploaded successfully.",
      data: { url: hostedUrl },
    });
  } catch (error) {
    console.error("Upload avatar error:", error);

    res.status(500).json({
      success: false,
      message: "Failed to upload the image. Please try again.",
    });
  }
};
