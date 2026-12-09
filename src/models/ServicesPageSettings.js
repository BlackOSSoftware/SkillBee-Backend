import mongoose from 'mongoose';
import { cloudinaryMediaSchema } from './schemas/cloudinaryMedia.js';
import { toMediaValue } from './Service.js';

const servicesPageSettingsSchema = new mongoose.Schema(
  {
    key: { type: String, default: 'default', unique: true },
    heroHeading: { type: String, trim: true, maxlength: 300, default: 'Our Services' },
    heroDescription: {
      type: String,
      trim: true,
      maxlength: 1000,
      default: 'Explore our professional services designed for regulated industries.',
    },
    heroImage: { type: cloudinaryMediaSchema, default: null },
    heroImageAlt: { type: String, trim: true, maxlength: 300, default: '' },
    showCategoryFilter: { type: Boolean, default: true },
    pageSEO: {
      metaTitle: { type: String, trim: true, maxlength: 120, default: '' },
      metaDescription: { type: String, trim: true, maxlength: 320, default: '' },
      canonicalUrl: { type: String, trim: true, maxlength: 1000, default: '' },
      robotsIndex: { type: Boolean, default: true },
      robotsFollow: { type: Boolean, default: true },
      ogTitle: { type: String, trim: true, maxlength: 120, default: '' },
      ogDescription: { type: String, trim: true, maxlength: 320, default: '' },
      ogImage: { type: String, trim: true, maxlength: 1000, default: '' },
      focusKeyword: { type: String, trim: true, maxlength: 100, default: '' },
    },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { timestamps: true, versionKey: false }
);

servicesPageSettingsSchema.pre('validate', function normalizeMedia() {
  this.heroImage = toMediaValue(this.heroImage);
});
servicesPageSettingsSchema.pre('save', function normalizeMediaSave() {
  this.heroImage = toMediaValue(this.heroImage);
});

servicesPageSettingsSchema.methods.toSettingsObject = function toSettingsObject() {
  return {
    heroHeading: this.heroHeading,
    heroDescription: this.heroDescription,
    heroImage: this.heroImage,
    heroImageAlt: this.heroImageAlt,
    showCategoryFilter: this.showCategoryFilter,
    pageSEO: this.pageSEO || {},
    updatedAt: this.updatedAt,
  };
};

export const ServicesPageSettings = mongoose.model('ServicesPageSettings', servicesPageSettingsSchema);
