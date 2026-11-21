import React from 'react';
import { Buffer } from 'node:buffer';
import { existsSync, readFileSync, unlinkSync } from 'node:fs';
import { join } from 'node:path';
import process from 'node:process';
import axios from 'axios';
import { encode } from 'fast-png';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { html2canvasMock } = vi.hoisted(() => ({ html2canvasMock: vi.fn() }));
vi.mock('html2canvas', () => ({ default: html2canvasMock }));
vi.mock('../src/components/common/Sidebar', () => ({ default: () => null }));

let responseFor;
axios.defaults.adapter = async (config) => ({
  data: await responseFor(config),
  status: 200,
  statusText: 'OK',
  headers: {},
  config,
});

const { default: PatientRecords } = await import('../src/pages/PatientDashboard/PatientRecords.jsx');
const onePixelPng = `data:image/png;base64,${Buffer.from(encode({
  width: 1,
  height: 1,
  channels: 4,
  data: new Uint8Array([255, 255, 255, 255]),
})).toString('base64')}`;

describe('prescription PDF export', () => {
  let consoleErrorSpy;
  const outputPath = join(process.cwd(), 'OejaSwasthSetu_Rx_Hypertension.pdf');

  beforeEach(() => {
    responseFor = async (config) => {
      if (config.url === '/patients/profile') return { _id: 'patient-1' };
      if (config.url === '/medical-records/patient/patient-1') {
        return [{
          _id: 'record-1',
          condition: 'Hypertension',
          createdAt: '2026-01-15T12:00:00.000Z',
          medications: [],
        }];
      }
      if (config.url === '/medical-records/access-requests') return [];
      return {};
    };
    html2canvasMock.mockResolvedValue({
      width: 1,
      height: 1,
      toDataURL: () => onePixelPng,
    });
    consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    consoleErrorSpy.mockRestore();
    if (existsSync(outputPath)) unlinkSync(outputPath);
  });

  it('renders the prescription to a canvas and creates a downloadable PDF', async () => {
    render(<PatientRecords />);
    const buttons = await screen.findAllByRole('button', { name: 'Download PDF' });
    fireEvent.click(buttons[0]);

    await waitFor(() => expect(html2canvasMock).toHaveBeenCalled());
    await waitFor(() => expect(existsSync(outputPath)).toBe(true));
    expect(readFileSync(outputPath).subarray(0, 5).toString()).toBe('%PDF-');
    await waitFor(() => expect(screen.getAllByRole('button', { name: 'Download PDF' })).toHaveLength(2));
    expect(consoleErrorSpy).not.toHaveBeenCalled();
    expect(html2canvasMock).toHaveBeenCalledWith(
      document.getElementById('prescription-record-1'),
      expect.objectContaining({ scale: 2, useCORS: true, backgroundColor: '#ffffff' })
    );
  });
});
