import React from 'react';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { Provider } from 'react-redux';
import { configureStore } from '@reduxjs/toolkit';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

vi.mock('../src/components/common/Navbar', () => ({ default: () => <nav>Navbar</nav> }));
vi.mock('../src/components/common/Footer', () => ({ default: () => <footer>Footer</footer> }));
vi.mock('../src/components/common/Sidebar', () => ({ default: () => <aside>Sidebar</aside> }));

const mockOejaScanService = {
  getBootstrap: vi.fn().mockResolvedValue({ data: { config: null, policies: [], bookableFamily: [] } }),
  getMyCases: vi.fn().mockResolvedValue({ data: { cases: [] } }),
  getWorklist: vi.fn().mockResolvedValue({
    data: {
      worklist: [
        {
          caseId: 'case-1',
          caseNo: 'OS-20001',
          oejaCode: 'OP-TEST1234',
          status: 'reading',
          urgent: true,
          minutesRemaining: 45,
          modality: 'CR',
          bodyPart: 'CHEST',
          ageYears: 42,
          sex: 'M',
          hasCentreReport: true,
          comparisonDone: false,
        },
      ],
    },
  }),
  getRadiologyCase: vi.fn().mockResolvedValue({
    data: {
      case: {
        _id: 'case-1',
        oejaCode: 'OP-TEST1234',
        status: 'reading',
        urgent: true,
        modality: 'CR',
        bodyPart: 'CHEST',
        ageYears: 42,
        sex: 'M',
        hasCentreReport: true,
        intakeAnswers: {
          q1Symptoms: 'Persistent cough',
          q2History: 'None',
          q3Question: 'Is lungs clear?',
        },
      },
      items: [
        {
          _id: 'item-1',
          detectedType: 'dicom',
          sizeBytes: 204800,
          signedUrl: '/api/scan/storage/file/mock-token',
          leakCheckPassed: true,
        },
      ],
      template: { technique: 'PA view', findingsTemplate: 'Lungs clear.' },
      report: null,
      radiologistCredentials: { name: 'Dr. Anita Sharma', qualification: 'MD Radiodiagnosis', registrationNumber: 'NMC-12345' },
    },
  }),
  updateDraftReport: vi.fn().mockResolvedValue({ data: { success: true } }),
  requestSignOffOtp: vi.fn().mockResolvedValue({ data: { success: true, devOtp: '654321' } }),
  listResearchDatasets: vi.fn().mockResolvedValue({
    data: {
      datasets: [],
      withdrawalsCount: 2,
      eligibleItems: 1,
      poolSummary: {
        eligibleCasesCount: 1,
        eligibleItemsCount: 1,
        modalities: { CR: 1 },
        bodyParts: { CHEST: 1 },
        sexDistribution: { M: 1 },
        ageBands: { '40-49': 1 },
        previewItems: [
          {
            researchCode: 'OR-ABC12345',
            modality: 'CR',
            bodyPart: 'CHEST',
            ageBand: '40-49',
            sex: 'M',
            detectedType: 'dicom',
            sizeBytes: 102400,
            dateShifted: true,
            privateTagsDropped: true,
            faceRemovedHeadScan: false,
            leakCheckPassed: true,
          },
        ],
      },
    },
  }),
  exportResearchDataset: vi.fn().mockResolvedValue({
    data: {
      datasetVersion: {
        datasetVersion: 'DS-20261212-AAA111',
        studyTitle: 'Chest X-Ray Cohort',
        ethicsApprovalRef: 'IEC-2026-099',
        recordCount: 1,
        excludedWithdrawnCodesCount: 2,
        exportedAt: '2026-12-12T10:00:00.000Z',
      },
      records: [
        {
          researchCode: 'OR-ABC12345',
          filename: 'OR-ABC12345-CR.dcm',
          modality: 'CR',
          bodyPart: 'CHEST',
          ageBand: '40-49',
          sex: 'M',
          detectedType: 'dicom',
          sizeBytes: 102400,
          dateShifted: true,
          privateTagsDropped: true,
          faceRemovedHeadScan: false,
          leakCheckPassed: true,
          signedUrl: '/api/scan/storage/file/research-token',
        },
      ],
    },
  }),
};

vi.mock('../src/services/oejaScanService', () => ({
  default: mockOejaScanService,
}));

const { default: ScanIntakePage } = await import('../src/pages/OejaScan/ScanIntakePage.jsx');
const { default: RadiologyPortalPage } = await import('../src/pages/OejaScan/RadiologyPortalPage.jsx');
const { default: ResearcherPortalPage } = await import('../src/pages/OejaScan/ResearcherPortalPage.jsx');

beforeAll(() => {
  window.scrollTo = vi.fn();
});

afterEach(() => {
  cleanup();
});

function createAuthStore(role = 'Patient') {
  return configureStore({
    reducer: {
      auth: () => ({
        isAuthenticated: true,
        role,
        user: { _id: 'u1', firstName: 'Ramesh', lastName: 'Kumar' },
      }),
    },
  });
}

function advanceStep1ToStep2(container) {
  const fileInput = container.querySelector('#phone-scan-input');
  const mockDicom = new File(['mock-dicom-content'], 'chest_xray.dcm', { type: 'application/dicom' });
  fireEvent.change(fileInput, { target: { files: [mockDicom] } });
  fireEvent.click(screen.getByRole('button', { name: /Continue to Symptoms & Speed/i }));
}

describe('OejaScan 3-Step Guided Wizard & Compliance Guardrails', () => {
  it('renders all 4 DPDP consent checkboxes unchecked by default on Step 3 and opens the legal terms modal', async () => {
    const { container } = render(
      <Provider store={createAuthStore()}>
        <MemoryRouter>
          <ScanIntakePage />
        </MemoryRouter>
      </Provider>
    );

    // Step 1 -> Step 2
    advanceStep1ToStep2(container);

    // Fill required clinical questions on Step 2 -> Step 3
    const symptomInput = await screen.findByPlaceholderText(/Persistent dry cough/i);
    fireEvent.change(symptomInput, { target: { value: 'Mild cough for 3 days' } });

    const questionInput = screen.getByPlaceholderText(/Confirm if infection cleared/i);
    fireEvent.change(questionInput, { target: { value: 'Please confirm chest is clear' } });

    fireEvent.click(screen.getByRole('button', { name: /Continue to Consent & Pay/i }));

    // Step 3: All 4 DPDP consent checkboxes must be unchecked by default
    const secondOpinion = await screen.findByTestId('consent-second_opinion');
    const research = screen.getByTestId('consent-research');
    const abha = screen.getByTestId('consent-abha_link');
    const paidVault = screen.getByTestId('consent-paid_vault');

    expect(secondOpinion.checked).toBe(false);
    expect(research.checked).toBe(false);
    expect(abha.checked).toBe(false);
    expect(paidVault.checked).toBe(false);

    // Legal terms modal opens cleanly on click
    const readTermsButtons = screen.getAllByRole('button', { name: /Read full legal terms/i });
    fireEvent.click(readTermsButtons[0]);
    expect(screen.getByRole('dialog')).toBeTruthy();
    expect(screen.getByText(/grievance@oejaswasthsetu.com/i)).toBeTruthy();
  });

  it('displays the Call 108 urgent red-flag banner immediately when chest pain is typed on Step 2', async () => {
    const { container } = render(
      <Provider store={createAuthStore()}>
        <MemoryRouter>
          <ScanIntakePage />
        </MemoryRouter>
      </Provider>
    );

    advanceStep1ToStep2(container);

    const symptomInput = await screen.findByPlaceholderText(/Persistent dry cough/i);
    fireEvent.change(symptomInput, { target: { value: 'Severe chest pain since morning' } });

    expect(screen.getByText(/RED-FLAG SYMPTOM DETECTED/i)).toBeTruthy();
    expect(screen.getByText(/Call 108 Now/i)).toBeTruthy();
  });
});

describe('Redesigned Radiologist & Researcher Portals', () => {
  it('renders Radiologist Reading Desk with status buckets, anonymous context, and progressive OTP sign-off', async () => {
    render(
      <Provider store={createAuthStore('Doctor')}>
        <MemoryRouter>
          <RadiologyPortalPage />
        </MemoryRouter>
      </Provider>
    );

    expect(await screen.findByText(/Radiology Reading Desk/i)).toBeTruthy();
    expect(await screen.findByText(/Persistent cough/i)).toBeTruthy();
    expect(screen.getByText(/To Review/i)).toBeTruthy();
    expect(screen.getByText(/Needs Comparison/i)).toBeTruthy();

    // Fill Key Impression and trigger progressive-disclosure OTP sign flow
    const impressionBox = screen.getByPlaceholderText(/State your clear, concise second-opinion conclusion/i);
    fireEvent.change(impressionBox, { target: { value: 'Normal chest radiograph.' } });

    fireEvent.click(screen.getByRole('button', { name: /Sign & Lock Report via OTP/i }));

    expect(await screen.findByText(/654321/)).toBeTruthy();
    expect(screen.getByRole('button', { name: /Verify OTP & Sign/i })).toBeTruthy();
  });

  it('renders dedicated Researcher Portal with pool breakdown and clickable export file download links', async () => {
    render(
      <Provider store={createAuthStore('Researcher')}>
        <MemoryRouter>
          <ResearcherPortalPage />
        </MemoryRouter>
      </Provider>
    );

    expect(await screen.findByText(/Medical Research Datasets/i)).toBeTruthy();
    expect(await screen.findByText(/OR-ABC12345/i)).toBeTruthy();

    fireEvent.change(screen.getByPlaceholderText(/Thoracic X-Ray Triage Validation/i), {
      target: { value: 'Chest X-Ray Cohort' },
    });
    fireEvent.change(screen.getByPlaceholderText(/IEC-2026-041/i), {
      target: { value: 'IEC-2026-099' },
    });

    fireEvent.click(screen.getByRole('button', { name: /Generate Export & Download Links/i }));

    expect(await screen.findByText(/DS-20261212-AAA111/)).toBeTruthy();
    const downloadLink = screen.getByRole('link', { name: /Download/i });
    expect(downloadLink.getAttribute('href')).toBe('/api/scan/storage/file/research-token');
  });
});
