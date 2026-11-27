const express = require("express");
const router = express.Router();

const Campaign = require("../Models/Campaign");
const upload = require("../middleware/uploadCampaign");
const { protect, authorize } = require("../middleware/auth");
const cloudinary = require("../config/cloudinary");
const mongoose = require("mongoose");

// Public campaign listing for the storefront.
router.get("/", async (req, res) => {
  try {
    const campaigns = await Campaign.find({}).sort({ createdAt: -1 }).lean();
    return res.json({ success: true, campaigns });
  } catch (err) {
    console.error("Campaign fetch error:", err);
    return res.status(500).json({
      success: false,
      message: "Failed to fetch campaigns",
    });
  }
});

// Admins create campaigns by sending multipart/form-data with campaignName
// and one or more files under the `images` field.
router.post(
  "/",
  protect,
  authorize("admin"),
  upload.array("images", 20),
  async (req, res) => {
    try {
      const campaignName = typeof req.body.campaignName === "string"
        ? req.body.campaignName.trim()
        : "";

      if (!campaignName) {
        return res.status(400).json({
          success: false,
          message: "Campaign name is required",
        });
      }

      if (!req.files?.length) {
        return res.status(400).json({
          success: false,
          message: "At least one campaign image is required",
        });
      }

      const campaign = await Campaign.create({
        campaignName,
        images: req.files.map((file) => ({
          url: file.path,
          publicId: file.filename,
        })),
      });

      return res.status(201).json({ success: true, campaign });
    } catch (err) {
      console.error("Campaign create error:", err);
      return res.status(500).json({
        success: false,
        message: "Failed to create campaign",
      });
    }
  }
);

// Update a campaign name and/or its image gallery. Existing images are kept
// unless their public IDs are listed in `removeImagePublicIds`.
router.put(
  "/:id",
  protect,
  authorize("admin"),
  upload.array("images", 20),
  async (req, res) => {
    try {
      if (!mongoose.isValidObjectId(req.params.id)) {
        return res.status(400).json({ success: false, message: "Invalid campaign ID" });
      }

      const campaign = await Campaign.findById(req.params.id);
      if (!campaign) {
        return res.status(404).json({ success: false, message: "Campaign not found" });
      }

      if (typeof req.body.campaignName === "string") {
        const campaignName = req.body.campaignName.trim();
        if (!campaignName) {
          return res.status(400).json({ success: false, message: "Campaign name cannot be empty" });
        }
        campaign.campaignName = campaignName;
      }

      let removeImagePublicIds = [];
      if (req.body.removeImagePublicIds) {
        try {
          removeImagePublicIds = JSON.parse(req.body.removeImagePublicIds);
        } catch {
          return res.status(400).json({ success: false, message: "Invalid image removal list" });
        }
        if (!Array.isArray(removeImagePublicIds) || !removeImagePublicIds.every((id) => typeof id === "string")) {
          return res.status(400).json({ success: false, message: "Invalid image removal list" });
        }
      }

      const removedImages = campaign.images.filter((image) => removeImagePublicIds.includes(image.publicId));
      const retainedImages = campaign.images.filter((image) => !removeImagePublicIds.includes(image.publicId));
      let orderedRetainedImages = retainedImages;

      if (req.body.imageOrder !== undefined) {
        let imageOrder;
        try {
          imageOrder = JSON.parse(req.body.imageOrder);
        } catch {
          return res.status(400).json({ success: false, message: "Invalid image order" });
        }

        if (!Array.isArray(imageOrder) || !imageOrder.every((id) => typeof id === "string")) {
          return res.status(400).json({ success: false, message: "Invalid image order" });
        }

        const retainedByPublicId = new Map(retainedImages.map((image) => [image.publicId, image]));
        if (new Set(imageOrder).size !== imageOrder.length || imageOrder.some((id) => !retainedByPublicId.has(id))) {
          return res.status(400).json({ success: false, message: "Image order must contain existing campaign images" });
        }

        orderedRetainedImages = [
          ...imageOrder.map((id) => retainedByPublicId.get(id)),
          ...retainedImages.filter((image) => !imageOrder.includes(image.publicId)),
        ];
      }

      const newImages = (req.files || []).map((file) => ({ url: file.path, publicId: file.filename }));
      campaign.images = [...orderedRetainedImages, ...newImages];

      if (!campaign.images.length) {
        return res.status(400).json({ success: false, message: "A campaign must have at least one image" });
      }

      await campaign.save();
      await Promise.allSettled(
        removedImages.map((image) => cloudinary.uploader.destroy(image.publicId))
      );

      return res.json({ success: true, campaign });
    } catch (err) {
      console.error("Campaign update error:", err);
      return res.status(500).json({ success: false, message: "Failed to update campaign" });
    }
  }
);

module.exports = router;
