import React from "react";
import api from "../services/api";

function UploadFile() {

  const handleSubmit = async (e) => {
    e.preventDefault();

    const formData = new FormData();
    formData.append("patientName", e.target.patientName.value);
    formData.append("file", e.target.file.files[0]); // attach file

    try {
      const res = await api.post("/medical-records/upload", formData);

      console.log(res.data);
      alert("File uploaded successfully!");
      e.target.reset(); // clear form

    } catch (err) {
      console.error(err);
      alert("Upload failed!");
    }
  };

  return (
    <form onSubmit={handleSubmit}>
      <input type="text" name="patientName" placeholder="Patient Name" required />
      <input type="file" name="file" accept=".pdf,.jpg,.png" required />
      <button type="submit">Upload</button>
    </form>
  );
}

export default UploadFile;