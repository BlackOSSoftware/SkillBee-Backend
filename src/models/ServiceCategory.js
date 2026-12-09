import mongoose from 'mongoose';

const serviceCategorySchema = new mongoose.Schema(
  {
    name: { type: String, trim: true, maxlength: 120, required: true },
    slug: { type: String, trim: true, lowercase: true, maxlength: 200, required: true },
    description: { type: String, trim: true, maxlength: 500, default: '' },
    icon: { type: String, trim: true, maxlength: 80, default: '' },
    status: {
      type: String,
      enum: ['active', 'inactive'],
      default: 'active',
      index: true,
    },
    displayOrder: { type: Number, min: 0, default: 0 },
    deletedAt: { type: Date, default: null },
  },
  { timestamps: true, versionKey: false }
);

serviceCategorySchema.index({ slug: 1 }, { unique: true });

serviceCategorySchema.methods.toCategoryObject = function toCategoryObject() {
  return {
    id: this._id.toString(),
    name: this.name,
    slug: this.slug,
    description: this.description,
    icon: this.icon,
    status: this.status,
    displayOrder: this.displayOrder,
    createdAt: this.createdAt,
    updatedAt: this.updatedAt,
  };
};

export const ServiceCategory = mongoose.model('ServiceCategory', serviceCategorySchema);
