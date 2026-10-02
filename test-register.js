const axios = require('axios');
const FormData = require('form-data');
const fs = require('fs');

async function testDoctorRegistration() {
  const fd = new FormData();
  fd.append('firstName', 'Dr. Test');
  fd.append('lastName', 'User');
  fd.append('email', 'dr.test.user2@example.com');
  fd.append('password', 'password123');
  fd.append('phone', '1234567891');
  fd.append('specialization', 'Cardiology');
  fd.append('medicalRegistrationNumber', 'MED-123456');
  fd.append('qualifications', JSON.stringify([{ degree: 'MBBS', institution: 'Test Medical College', yearCompleted: 2010 }]));
  fd.append('experienceYears', '15');
  fd.append('clinicName', 'Test Heart Clinic');
  fd.append('clinicAddress', '123 Health Ave');
  fd.append('consultationFee', '500');

  // Attach files
  fd.append('medicalLicense', fs.createReadStream('d:\\Oeja-Web-Application\\dummy_files\\test.pdf'));
  fd.append('degreeCertificate', fs.createReadStream('d:\\Oeja-Web-Application\\dummy_files\\test.pdf'));
  fd.append('governmentIdProof', fs.createReadStream('d:\\Oeja-Web-Application\\dummy_files\\test.jpg'));

  try {
    console.log('Sending request...');
    const response = await axios.post('https://curtis-positions-donor-ridge.trycloudflare.com/api/auth/register-doctor', fd, {
      headers: fd.getHeaders()
    });
    console.log('Success!', response.status, response.data);
  } catch (error) {
    console.error('Failed:', error.response ? error.response.data : error.message);
  }
}

testDoctorRegistration();
