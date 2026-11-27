import mongoose from 'mongoose';

const announcementSchema = new mongoose.Schema(
  {
    title: { type: String, trim: true, maxlength: 200, default: '' },
    message: { type: String, required: true, trim: true, maxlength: 500 },
    link: { type: String, trim: true, maxlength: 500, default: '' },
    isActive: { type: Boolean, default: true, index: true },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    deletedAt: { type: Date, default: null, index: true },
  },
  { timestamps: true, versionKey: false }
);

announcementSchema.index({ isActive: 1, createdAt: 1 });

announcementSchema.methods.toAdminObject = function toAdminObject() {
  return {
    id: this._id.toString(),
    title: this.title,
    message: this.message,
    link: this.link,
    isActive: this.isActive,
    createdBy: this.createdBy?.toString?.() || null,
    updatedBy: this.updatedBy?.toString?.() || null,
    createdAt: this.createdAt,
    updatedAt: this.updatedAt,
  };
};

announcementSchema.methods.toPublicObject = function toPublicObject() {
  return {
    id: this._id.toString(),
    title: this.title,
    message: this.message,
    link: this.link,
  };
};

export const Announcement = mongoose.model('Announcement', announcementSchema);
