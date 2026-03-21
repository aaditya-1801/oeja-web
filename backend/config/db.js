import mongoose from 'mongoose';

const connectDB = async () => {
  try {
    // This connects to the URI we defined in the .env file
    const conn = await mongoose.connect(process.env.MONGO_URI);
    console.log(`MongoDB Connected: ${conn.connection.host}`);
  } catch (error) {
    console.error(`Error connecting to MongoDB: ${error.message}`);
    process.exit(1); // Exit process with failure so the server doesn't hang
  }
};

export default connectDB;