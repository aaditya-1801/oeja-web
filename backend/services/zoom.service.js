// Zoom Meeting Service — currently mocked for development
// To go live: set up a Server-to-Server OAuth app on marketplace.zoom.us
// and replace createZoomMeeting with the real Axios calls
// Required .env vars when going live:
// ZOOM_ACCOUNT_ID, ZOOM_CLIENT_ID, ZOOM_CLIENT_SECRET

export const createZoomMeeting = async ({ doctorName, patientName }) => {
  console.log(`[ZOOM MOCK] Creating meeting for ${doctorName} & ${patientName}`);

  // Returns the same shape as the real Zoom API response
  // so no other code needs to change when you go live
  return {
    meetingId: `MOCK-${Date.now()}`,
    joinUrl: `https://zoom.us/j/mock-meeting-${Date.now()}`,
    startUrl: `https://zoom.us/s/mock-meeting-${Date.now()}`,
    password: '123456',
  };
};