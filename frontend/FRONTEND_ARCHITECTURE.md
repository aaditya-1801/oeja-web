# Frontend Architecture

This document explains the structure of the frontend application for OejaSwasthSetu.

## 1. Main entry points

- src/main.jsx
  - Bootstraps the React app
  - Wraps the app in React Router and Redux Provider
- src/App.jsx
  - Renders the global layout and routes
- src/index.css
  - Global styles and Tailwind base styles

## 2. Folder structure

```text
frontend/
├── public/                  # Static assets served as-is
├── src/
│   ├── assets/              # Images, icons, and other static resources
│   ├── components/          # Reusable UI components
│   │   ├── common/          # Shared navbar, footer, sidebar, etc.
│   │   ├── doctor/          # Doctor-specific UI components
│   │   ├── emergency/       # Emergency feature UI components
│   │   └── UploadFile.js    # Upload-related component
│   ├── pages/               # Feature pages by role/section
│   │   ├── AdminDashboard/
│   │   ├── AskDoc/
│   │   ├── Auth/
│   │   ├── Careers/
│   │   ├── DoctorDashboard/
│   │   ├── Home/
│   │   ├── PartnerDashboard/
│   │   ├── PatientDashboard/
│   │   ├── Research/
│   │   ├── Team/
│   │   └── VolunteerDashboard/
│   ├── routes/              # Routing setup and route guards
│   │   ├── AppRoutes.jsx
│   │   ├── PrivateRoute.jsx
│   │   └── RoleRoute.jsx
│   ├── services/            # API clients and external service wrappers
│   │   ├── api.js
│   │   ├── chat.service.js
│   │   └── askdoc.service.js
│   ├── store/               # Redux store and slices
│   │   ├── index.js
│   │   └── slices/
│   ├── utils/               # Helper utilities and session helpers
│   ├── App.css              # App-level styles
│   ├── App.jsx              # Main app component
│   ├── index.css            # Global CSS entry
│   └── main.jsx             # Application bootstrap
├── package.json             # Frontend dependencies and scripts
├── vite.config.js           # Vite configuration
├── tailwind.config.js       # Tailwind configuration
└── .env / .env.example      # Environment variables for frontend
```

## 3. How the frontend is organized

### Pages
The pages folder contains one folder per feature area or dashboard. Each page is usually a React component representing a route.

### Components
Components are split into:
- common: shared UI across the app
- doctor: doctor-specific UI such as prescription modals
- emergency: emergency trigger and related UI

### Routes
The routes folder handles:
- app route definitions
- private access checks
- role-based route protection

### State management
Redux is used for app-level state. The store layer contains slices for authentication and chat.

### API layer
The services folder wraps HTTP calls and keeps API logic away from UI pages.

## 4. Development flow

- Start the app with npm run dev
- Build for production with npm run build
- Lint the project with npm run lint

## 5. Notes

- The app uses Vite for development and build tooling.
- Tailwind CSS is used for styling.
- Environment values are loaded from .env files and referenced with Vite-style variables like VITE_API_URL.
