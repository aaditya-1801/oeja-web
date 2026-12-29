import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import { canonicalPhone } from '../src/modules/auth/phone.js';

const userSchema = new mongoose.Schema(
  {
    // Retain the old value when reading existing patient records.
    authMethod: { type: String, enum: ['password', 'phone', 'google'], default: 'password' },
    googleSubject: { type: String, select: false },
    authSessionSerial: { type: Number, default: 0, select: false },
    authPhone: { type: String, select: false },
    firstName: { 
      type: String, 
      required: [function () { return this.role !== 'Patient' || this.authMethod !== 'phone'; }, 'First name is required'],
      trim: true 
    },
    lastName: { 
      type: String, 
      required: [function () { return this.role !== 'Patient' || this.authMethod !== 'phone'; }, 'Last name is required'],
      trim: true 
    },
    email: { 
      type: String, 
      required: [function () { return this.role !== 'Patient' || this.authMethod !== 'phone'; }, 'Email is required'],
      lowercase: true, 
      trim: true 
    },
    password: { 
      type: String, 
      required: [function () { return this.role !== 'Patient' || this.authMethod === 'password'; }, 'Password is required'],
      minlength: 8 
    },
    role: { 
      type: String, 
      enum: ['Patient', 'Doctor', 'Partner', 'Volunteer', 'Helper', 'Admin', 'Researcher'],
      required: true 
    },
    phone: { 
      type: String, 
      required: [true, 'Phone number is required'] 
    },
    gender: {
      type: String,
      enum: ['Male', 'Female', 'Other', 'Prefer not to say', ''],
      default: ''
    },
    // ---> NEW: Approval Status Field <---
    status: {
      type: String,
      enum: ['Pending', 'Approved', 'Rejected'],
      default: function() {
        return ['Partner', 'Doctor', 'Helper'].includes(this.role) ? 'Pending' : 'Approved';
      }
    },
    isActive: { 
      type: Boolean, 
      default: true 
    },
  },
  { 
    timestamps: true 
  }
);

userSchema.index({ email: 1 }, { name: 'auth_email_unique', unique: true, partialFilterExpression: { email: { $type: 'string' } } });
userSchema.index({ googleSubject: 1 }, { unique: true, partialFilterExpression: { googleSubject: { $type: 'string' } } });
userSchema.index({ phone: 1 }, { name: 'user_contact_phone' });
userSchema.index({ authPhone: 1 }, { name: 'user_canonical_contact_phone' });

userSchema.pre('validate', function () {
  if (this.authMethod === 'phone' && (this.isNew || this.isModified('authMethod'))) {
    this.invalidate('authMethod', 'New accounts require email and password registration.');
  }
  if (this.authMethod === 'google' && (this.isNew || this.isModified('authMethod')) &&
      (this.role !== 'Patient' || !this.googleSubject)) {
    this.invalidate('authMethod', 'A Google registration requires a linked patient identity.');
  }
  if (this.isNew || this.isModified('phone')) this.authPhone = canonicalPhone(this.phone);
});
userSchema.pre(['updateOne', 'updateMany', 'findOneAndUpdate', 'replaceOne'], function () {
  const update = this.getUpdate();
  const phone = update?.$set?.phone ?? update?.phone;
  if (phone !== undefined) {
    if (update.$set) update.$set.authPhone = canonicalPhone(phone);
    else update.authPhone = canonicalPhone(phone);
  }
});

userSchema.pre('save', async function (next) {
  if (!this.isModified('password') || !this.password) return next();
  
  try {
    const salt = await bcrypt.genSalt(12);
    this.password = await bcrypt.hash(this.password, salt);
    next();
  } catch (error) {
    next(error);
  }
});

userSchema.methods.matchPassword = async function (enteredPassword) {
  if (!this.password) return false;
  return await bcrypt.compare(enteredPassword, this.password);
};

const User = mongoose.model('User', userSchema);

export default User;
