import mongoose from 'mongoose';

const statField = {
  type: Number,
  required: true,
  default: 0,
  min: 0,
  max: 1000000,
  validate: {
    validator: Number.isInteger,
    message: '{PATH} must be an integer',
  },
};

/**
 * Singleton company statistics shown on the public "Why SkillBee" page.
 * `yearsInBusiness` is manually managed by Super Admin — it is NOT derived
 * from the founding year so admins control the displayed value explicitly.
 */
const companyStatisticsSchema = new mongoose.Schema(
  {
    key: { type: String, default: 'default', unique: true },
    yearsInBusiness: statField,
    students: statField,
    placements: statField,
    lecturers: statField,
    staff: statField,
    courses: statField,
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { timestamps: true, versionKey: false }
);

companyStatisticsSchema.methods.toPublicObject = function toPublicObject() {
  return {
    yearsInBusiness: this.yearsInBusiness,
    students: this.students,
    placements: this.placements,
    lecturers: this.lecturers,
    staff: this.staff,
    courses: this.courses,
    updatedAt: this.updatedAt,
  };
};

companyStatisticsSchema.methods.toAdminObject = function toAdminObject() {
  return {
    id: this._id.toString(),
    yearsInBusiness: this.yearsInBusiness,
    students: this.students,
    placements: this.placements,
    lecturers: this.lecturers,
    staff: this.staff,
    courses: this.courses,
    updatedBy: this.updatedBy?._id
      ? {
          id: this.updatedBy._id.toString(),
          firstName: this.updatedBy.firstName,
          lastName: this.updatedBy.lastName,
          email: this.updatedBy.email,
        }
      : this.updatedBy?.toString?.() || null,
    createdAt: this.createdAt,
    updatedAt: this.updatedAt,
  };
};

export const CompanyStatistics = mongoose.model('CompanyStatistics', companyStatisticsSchema);
