import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';

const userSchema = new mongoose.Schema(
  {
    firstName: { 
      type: String, 
      required: [true, 'First name is required'], 
      trim: true 
    },
    lastName: { 
      type: String, 
      required: [true, 'Last name is required'], 
      trim: true 
    },
    email: { 
      type: String, 
      required: [true, 'Email is required'], 
      unique: true, 
      lowercase: true, 
      trim: true 
    },
    password: { 
      type: String, 
      required: [true, 'Password is required'], 
      minlength: 8 
    },
    role: { 
      type: String, 
      enum: ['Patient', 'Doctor', 'Partner', 'Volunteer', 'Helper', 'Admin'],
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
        // Doctors and Partners require manual admin approval. Helpers need to
        // sign in to complete/monitor verification, so their Rekha approval is
        // tracked on the Helper profile rather than blocking the User account.
        return (this.role === 'Partner' || this.role === 'Doctor') ? 'Pending' : 'Approved';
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

userSchema.pre('save', async function (next) {
  if (!this.isModified('password')) return next();
  
  try {
    const salt = await bcrypt.genSalt(12);
    this.password = await bcrypt.hash(this.password, salt);
    next();
  } catch (error) {
    next(error);
  }
});

userSchema.methods.matchPassword = async function (enteredPassword) {
  return await bcrypt.compare(enteredPassword, this.password);
};

const User = mongoose.model('User', userSchema);

export default User;
