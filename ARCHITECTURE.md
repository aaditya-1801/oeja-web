# OejaSwasthSetu: Full File Architecture Design

This document outlines the high-level architecture, module responsibilities, and directory structure for the **OejaSwasthSetu** application.

## 1. High-Level System Overview
OejaSwasthSetu is a comprehensive healthcare management application built on a modern MERN stack with real-time capabilities. 

**Key Entities:**
- **Users**: Authentication & basic info.
- **Patients**: Medical history, appointments, and records.
- **Doctors**: Scheduling, prescriptions, and consultations.
- **Partners**: External entities (e.g., diagnostic labs, pharmacies).
- **Admins**: System monitoring and overall management.

### Tech Stack
* **Frontend:** React 19, Vite, Redux Toolkit, React Router DOM, Tailwind CSS, Socket.io-client.
* **Backend:** Node.js, Express.js, MongoDB (Mongoose), Socket.io (Real-time events).
* **Integrations:** Razorpay (Payments), Cloudinary (Media storage), Nodemailer (Emails), JWT (Authentication), bcryptjs.

---

## 2. Backend Architecture (`/backend`)

The backend follows a standard MVC (Model-View-Controller) patterned REST API augmented with a Socket.io server for real-time capabilities (like notifications or chat).

```text
backend/
├── config/           # Database connection and environment configurations
├── controllers/      # Business logic handling requests and returning responses
├── middleware/       # Custom middlewares (auth, error handling, upload)
├── models/           # Mongoose schemas and database models
├── routes/           # Express route definitions pointing to controllers
├── services/         # Third-party services (e.g., Emails, Payment Gateways)
├── sockets/          # Real-time event handlers via Socket.io
├── utils/            # Helper functions and constants
├── validations/      # Request data validation schemas (e.g., using Joi)
├── .env              # Environment variables
└── server.js         # Application entry point (Express app & HTTP Server integration)
```

### 2.1 Core Modules & Models
- **Auth & Users**: `User.js`, `auth.routes.js`
- **Profiles**: `Patient.js`, `Doctor.js`, `Partner.js`, corresponding routes.
- **Appointments & Records**: `Appointment.js`, `MedicalRecord.js`, `Prescription.js`, `LabReport.js`, `Schedule.js`.
- **System & Activity**: `AuditLog.js`, `Notification.js`, `Review.js`.
- **Billing**: `Payment.js`, `payment.routes.js`.

### 2.2 Entry Point Flow (`server.js`)
1. Connects to MongoDB via Mongoose.
2. Initializes Express App with CORS, Morgan (logging), and body-parsers.
3. Mounts the main API router (`/api`).
4. Attaches generic error handlers.
5. Wraps the app in an `http.Server` to attach `Socket.io` (`initSocket` from `/sockets/index.js`).

---

## 3. Frontend Architecture (`/frontend`)

The frontend is a unified Single Page Application (SPA) utilizing Vite for fast builds and React Router for view management. Redux toolkit handles complex global states.

```text
frontend/
├── public/           # Static assets (favicons, etc.)
├── src/
│   ├── assets/       # Images, icons, and bundled static files
│   ├── components/   # Reusable UI components
│   │   ├── charts/   # Data visualization components
│   │   ├── common/   # Shared components (Buttons, Modals, Navbars)
│   │   ├── doctor/   # Doctor-specific components
│   │   └── forms/    # Form inputs and handlers
│   ├── hooks/        # Custom React hooks (e.g., useAuth, useSocket)
│   ├── pages/        # Route-level components (Views)
│   │   ├── AdminDashboard/
│   │   ├── Auth/
│   │   ├── DoctorDashboard/
│   │   ├── Home/
│   │   ├── PartnerDashboard/
│   │   └── PatientDashboard/
│   ├── routes/       # React Router configuration and guards (Private Routes)
│   ├── services/     # API request handlers (Axios instances, endpoints)
│   ├── store/        # Redux store configuration and slices
│   ├── utils/        # Utility functions (date formatters, local storage)
│   ├── App.jsx       # Root component wrapping routes and context providers
│   ├── main.jsx      # React DOM rendering entry point
│   └── index.css     # Global styles and Tailwind imports
├── .env              # Environment variables acting as build configs
├── tailwind.config.js# Tailwind CSS design system configuration
└── vite.config.js    # Vite bundler configuration
```

### 3.1 View Architecture (Pages)
The app employs heavily role-based dashboards:
- **Home**: Public landing pages.
- **Auth**: Login, Registration, Password recovery flows.
- **Dashboards**: Separate modules for `Patient`, `Doctor`, `Partner`, and `Admin` ensuring separation of concerns and optimized code-splitting chunks.

---

## 4. Root & Deployment configurations

```text
OejaSwasthSetu/
├── backend/
├── frontend/
├── .env                  # Global environment orchestrations
├── docker-compose.yml    # Container orchestration for seamless deployment
└── README.md             # Project overview and setup instructions
```

The presence of `docker-compose.yml` indicates that the application (both frontend and backend, likely along with a MongoDB instance) can be spun up simultaneously inside Docker containers for consistent development and production environments.
