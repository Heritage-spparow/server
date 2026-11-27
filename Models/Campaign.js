const mongoose = require("mongoose");

const campaignImageSchema = new mongoose.Schema(
  {
    url: {
      type: String,
      required: true,
      trim: true,
    },
    publicId: {
      type: String,
      required: true,
      trim: true,
    },
  },
  { _id: false }
);

const campaignSchema = new mongoose.Schema(
  {
    campaignName: {
      type: String,
      required: true,
      trim: true,
    },
    images: {
      type: [campaignImageSchema],
      required: true,
      validate: {
        validator: (images) => images.length > 0,
        message: "At least one campaign image is required",
      },
    },
  },
  { timestamps: true }
);

module.exports = mongoose.model("Campaign", campaignSchema);
