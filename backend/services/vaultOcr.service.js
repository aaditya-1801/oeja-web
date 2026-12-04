import zlib from 'node:zlib';
import MedicalRecord from '../models/MedicalRecord.js';
import storage from '../adapters/storage/index.js';
import logger from '../utils/logger.js';

/**
 * Reference catalog of common Indian diagnostic lab analytes for local OCR parsing.
 */
const LAB_BIOMARKERS = [
  // CBC
  {
    key: 'hemoglobin',
    name: 'Hemoglobin (Hb)',
    panel: 'CBC',
    unit: 'g/dL',
    refLow: 12.0,
    refHigh: 17.0,
    referenceRange: '12.0 - 17.0 g/dL',
    patterns: [/\b(?:ha?emoglobin|hb)\b[^\d\n]{0,20}(\d{1,2}(?:\.\d{1,2})?)/i],
  },
  {
    key: 'wbc',
    name: 'Total WBC Count',
    panel: 'CBC',
    unit: 'cells/uL',
    refLow: 4000,
    refHigh: 11000,
    referenceRange: '4000 - 11000 cells/uL',
    patterns: [/\b(?:wbc|total\s+leukocyte\s+count|tlc)\b[^\d\n]{0,20}(\d{3,6}(?:\.\d+)?)/i],
  },
  {
    key: 'rbc',
    name: 'RBC Count',
    panel: 'CBC',
    unit: 'million/uL',
    refLow: 4.0,
    refHigh: 5.9,
    referenceRange: '4.0 - 5.9 million/uL',
    patterns: [/\b(?:rbc\s*count|total\s+rbc)\b[^\d\n]{0,20}(\d(?:\.\d{1,2})?)/i],
  },
  {
    key: 'platelets',
    name: 'Platelet Count',
    panel: 'CBC',
    unit: 'lakh/uL',
    refLow: 1.5,
    refHigh: 4.5,
    referenceRange: '1.5 - 4.5 lakh/uL',
    patterns: [/\b(?:platelet(?:s)?(?:\s*count)?)\b[^\d\n]{0,20}(\d{1,3}(?:,\d{3})*(?:\.\d+)?)/i],
  },
  // Diabetes
  {
    key: 'hba1c',
    name: 'HbA1c',
    panel: 'Diabetes',
    unit: '%',
    refLow: 4.0,
    refHigh: 5.6,
    referenceRange: '4.0 - 5.6 %',
    patterns: [/\b(?:hba1c|hb\s*a1c|glycated\s+ha?emoglobin)\b[^\d\n]{0,20}(\d{1,2}(?:\.\d{1,2})?)/i],
  },
  {
    key: 'fbs',
    name: 'Fasting Blood Sugar (FBS)',
    panel: 'Diabetes',
    unit: 'mg/dL',
    refLow: 70,
    refHigh: 99,
    referenceRange: '70 - 99 mg/dL',
    patterns: [/\b(?:fasting\s+blood\s+(?:sugar|glucose)|fbs)\b[^\d\n]{0,20}(\d{2,3}(?:\.\d+)?)/i],
  },
  {
    key: 'ppbs',
    name: 'Postprandial Blood Sugar (PPBS)',
    panel: 'Diabetes',
    unit: 'mg/dL',
    refLow: 70,
    refHigh: 140,
    referenceRange: '< 140 mg/dL',
    patterns: [/\b(?:post\s*prandial\s+blood\s+(?:sugar|glucose)|ppbs)\b[^\d\n]{0,20}(\d{2,3}(?:\.\d+)?)/i],
  },
  // Lipid
  {
    key: 'total_cholesterol',
    name: 'Total Cholesterol',
    panel: 'Lipid Profile',
    unit: 'mg/dL',
    refLow: 0,
    refHigh: 200,
    referenceRange: '< 200 mg/dL',
    patterns: [/\b(?:total\s+cholesterol|cholesterol[\s,:-]+total)\b[^\d\n]{0,20}(\d{2,3}(?:\.\d+)?)/i],
  },
  {
    key: 'ldl',
    name: 'LDL Cholesterol',
    panel: 'Lipid Profile',
    unit: 'mg/dL',
    refLow: 0,
    refHigh: 100,
    referenceRange: '< 100 mg/dL',
    patterns: [/\b(?:ldl(?:\s+cholesterol)?)\b[^\d\n]{0,20}(\d{2,3}(?:\.\d+)?)/i],
  },
  {
    key: 'hdl',
    name: 'HDL Cholesterol',
    panel: 'Lipid Profile',
    unit: 'mg/dL',
    refLow: 40,
    refHigh: 999,
    referenceRange: '> 40 mg/dL',
    patterns: [/\b(?:hdl(?:\s+cholesterol)?)\b[^\d\n]{0,20}(\d{2,3}(?:\.\d+)?)/i],
  },
  {
    key: 'triglycerides',
    name: 'Triglycerides',
    panel: 'Lipid Profile',
    unit: 'mg/dL',
    refLow: 0,
    refHigh: 150,
    referenceRange: '< 150 mg/dL',
    patterns: [/\b(?:triglycerides?|tg)\b[^\d\n]{0,20}(\d{2,4}(?:\.\d+)?)/i],
  },
  // Thyroid
  {
    key: 'tsh',
    name: 'TSH',
    panel: 'Thyroid',
    unit: 'uIU/mL',
    refLow: 0.4,
    refHigh: 4.5,
    referenceRange: '0.4 - 4.5 uIU/mL',
    patterns: [/\b(?:tsh|thyroid\s+stimulating\s+hormone)\b[^\d\n]{0,20}(\d{1,3}(?:\.\d{1,3})?)/i],
  },
  {
    key: 'free_t4',
    name: 'Free T4',
    panel: 'Thyroid',
    unit: 'ng/dL',
    refLow: 0.8,
    refHigh: 1.8,
    referenceRange: '0.8 - 1.8 ng/dL',
    patterns: [/\b(?:free\s*t4|ft4)\b[^\d\n]{0,20}(\d(?:\.\d{1,2})?)/i],
  },
  // Kidney (KFT)
  {
    key: 'creatinine',
    name: 'Serum Creatinine',
    panel: 'KFT',
    unit: 'mg/dL',
    refLow: 0.6,
    refHigh: 1.3,
    referenceRange: '0.6 - 1.3 mg/dL',
    patterns: [/\b(?:serum\s+creatinine|creatinine)\b[^\d\n]{0,20}(\d(?:\.\d{1,2})?)/i],
  },
  {
    key: 'urea',
    name: 'Blood Urea',
    panel: 'KFT',
    unit: 'mg/dL',
    refLow: 15,
    refHigh: 45,
    referenceRange: '15 - 45 mg/dL',
    patterns: [/\b(?:blood\s+urea|serum\s+urea)\b[^\d\n]{0,20}(\d{1,3}(?:\.\d+)?)/i],
  },
  {
    key: 'uric_acid',
    name: 'Uric Acid',
    panel: 'KFT',
    unit: 'mg/dL',
    refLow: 3.4,
    refHigh: 7.0,
    referenceRange: '3.4 - 7.0 mg/dL',
    patterns: [/\b(?:uric\s+acid)\b[^\d\n]{0,20}(\d{1,2}(?:\.\d{1,2})?)/i],
  },
  // Liver (LFT)
  {
    key: 'bilirubin_total',
    name: 'Total Bilirubin',
    panel: 'LFT',
    unit: 'mg/dL',
    refLow: 0.2,
    refHigh: 1.2,
    referenceRange: '0.2 - 1.2 mg/dL',
    patterns: [/\b(?:total\s+bilirubin|bilirubin[\s,:-]+total)\b[^\d\n]{0,20}(\d{1,2}(?:\.\d{1,2})?)/i],
  },
  {
    key: 'sgot',
    name: 'SGOT (AST)',
    panel: 'LFT',
    unit: 'U/L',
    refLow: 5,
    refHigh: 40,
    referenceRange: '5 - 40 U/L',
    patterns: [/\b(?:sgot|ast(?:\s*\(sgot\))?)\b[^\d\n]{0,20}(\d{1,4}(?:\.\d+)?)/i],
  },
  {
    key: 'sgpt',
    name: 'SGPT (ALT)',
    panel: 'LFT',
    unit: 'U/L',
    refLow: 7,
    refHigh: 56,
    referenceRange: '7 - 56 U/L',
    patterns: [/\b(?:sgpt|alt(?:\s*\(sgpt\))?)\b[^\d\n]{0,20}(\d{1,4}(?:\.\d+)?)/i],
  },
  // Vitamins
  {
    key: 'vitamin_d',
    name: 'Vitamin D (25-OH)',
    panel: 'Vitamins',
    unit: 'ng/mL',
    refLow: 30,
    refHigh: 100,
    referenceRange: '30 - 100 ng/mL',
    patterns: [/\b(?:vitamin\s*d(?:\s*\(?25-?oh\)?)?|25-?oh\s+vitamin\s*d)\b[^\d\n]{0,20}(\d{1,3}(?:\.\d+)?)/i],
  },
  {
    key: 'vitamin_b12',
    name: 'Vitamin B12',
    panel: 'Vitamins',
    unit: 'pg/mL',
    refLow: 200,
    refHigh: 900,
    referenceRange: '200 - 900 pg/mL',
    patterns: [/\b(?:vitamin\s*b\s*12|vit\.?\s*b12)\b[^\d\n]{0,20}(\d{2,4}(?:\.\d+)?)/i],
  },
];

const decodePdfLiteralString = (raw) =>
  raw
    .replace(/\\n/g, '\n')
    .replace(/\\r/g, '\r')
    .replace(/\\t/g, '\t')
    .replace(/\\\(/g, '(')
    .replace(/\\\)/g, ')')
    .replace(/\\\\/g, '\\');

const decodePdfHexString = (hex) => {
  const clean = hex.replace(/\s+/g, '');
  if (!clean) return '';
  const padded = clean.length % 2 === 1 ? `${clean}0` : clean;
  const buf = Buffer.from(padded, 'hex');
  // Handle UTF-16BE BOM (FE FF) if present
  if (buf.length >= 2 && buf[0] === 0xfe && buf[1] === 0xff) {
    let out = '';
    for (let i = 2; i + 1 < buf.length; i += 2) {
      out += String.fromCharCode((buf[i] << 8) | buf[i + 1]);
    }
    return out;
  }
  return buf.toString('latin1');
};

const extractTextFromPdfContentStream = (streamStr) => {
  const parts = [];
  // Extract (text) Tj and <hex> Tj
  const tjRegex = /(?:\(([^()\\]*(?:\\.[^()\\]*)*)\)|<([0-9A-Fa-f\s]+)>)\s*Tj/g;
  let match;
  while ((match = tjRegex.exec(streamStr)) !== null) {
    if (match[1] !== undefined) parts.push(decodePdfLiteralString(match[1]));
    else if (match[2] !== undefined) parts.push(decodePdfHexString(match[2]));
  }
  // Extract [(a) -10 <4865>] TJ
  const tjArrRegex = /\[([^\]]+)\]\s*TJ/g;
  while ((match = tjArrRegex.exec(streamStr)) !== null) {
    const inner = match[1];
    const subRegex = /\(([^()\\]*(?:\\.[^()\\]*)*)\)|<([0-9A-Fa-f\s]+)>/g;
    let sub;
    const lineParts = [];
    while ((sub = subRegex.exec(inner)) !== null) {
      if (sub[1] !== undefined) lineParts.push(decodePdfLiteralString(sub[1]));
      else if (sub[2] !== undefined) lineParts.push(decodePdfHexString(sub[2]));
    }
    if (lineParts.length) parts.push(lineParts.join(''));
  }
  return parts.join('\n');
};

/**
 * Pure-Node PDF text extractor (supports both uncompressed and FlateDecode streams).
 */
export const extractTextFromPdfBuffer = (buffer) => {
  const latin1 = buffer.toString('latin1');
  const extractedChunks = [];

  // 1. Decompress FlateDecode / raw PDF streams and parse Tj / TJ operators
  const streamRegex = /stream\r?\n([\s\S]*?)\r?\nendstream/g;
  let match;
  while ((match = streamRegex.exec(latin1)) !== null) {
    const rawStream = Buffer.from(match[1], 'latin1');
    let decodedStr = '';
    try {
      decodedStr = zlib.inflateSync(rawStream).toString('latin1');
    } catch {
      decodedStr = rawStream.toString('latin1');
    }
    const text = extractTextFromPdfContentStream(decodedStr);
    if (text.trim()) {
      extractedChunks.push(text);
    }
  }

  // 2. Fallback: parse top-level Tj operators or plain printable lines (e.g., simple generated PDFs)
  if (!extractedChunks.length) {
    const direct = extractTextFromPdfContentStream(latin1);
    if (direct.trim()) {
      extractedChunks.push(direct);
    } else {
      const printable = latin1
        .replace(/[^\x20-\x7E\r\n]/g, ' ')
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter((line) => line.length >= 4 && !line.startsWith('%PDF') && !/^\d+\s+\d+\s+obj/.test(line));
      extractedChunks.push(printable.join('\n'));
    }
  }

  return extractedChunks.join('\n').trim();
};

/**
 * Optional local Tesseract OCR for JPEG/PNG lab photos (if tesseract.js is installed),
 * gracefully falling back to printable metadata text when unavailable.
 */
export const extractTextFromImageBuffer = async (buffer) => {
  try {
    const mod = await import('tesseract.js');
    const worker = await mod.createWorker('eng');
    try {
      const { data } = await worker.recognize(buffer);
      return (data?.text || '').trim();
    } finally {
      await worker.terminate();
    }
  } catch {
    // Graceful fallback when tesseract.js is not installed in the local environment
    const ascii = buffer
      .toString('latin1')
      .replace(/[^\x20-\x7E\n]/g, ' ')
      .replace(/\s{2,}/g, ' ')
      .trim();
    return ascii.length > 10 ? ascii.slice(0, 4000) : '';
  }
};

export const classifyLabFlag = (numericValue, refLow, refHigh) => {
  if (!Number.isFinite(numericValue)) return 'unknown';
  if (Number.isFinite(refLow) && numericValue < refLow) return 'low';
  if (Number.isFinite(refHigh) && numericValue > refHigh) return 'high';
  return 'normal';
};

export const parseLabValuesFromText = (rawText = '') => {
  const text = String(rawText || '').trim();
  const values = [];
  const matchedKeys = new Set();

  for (const bio of LAB_BIOMARKERS) {
    for (const pattern of bio.patterns) {
      const match = pattern.exec(text);
      if (match && match[1] && !matchedKeys.has(bio.key)) {
        const cleaned = match[1].replace(/,/g, '');
        const numericValue = Number(cleaned);
        if (Number.isFinite(numericValue)) {
          matchedKeys.add(bio.key);
          values.push({
            key: bio.key,
            name: bio.name,
            panel: bio.panel,
            value: cleaned,
            numericValue,
            unit: bio.unit,
            refLow: bio.refLow,
            refHigh: bio.refHigh,
            referenceRange: bio.referenceRange,
            flag: classifyLabFlag(numericValue, bio.refLow, bio.refHigh),
          });
          break;
        }
      }
    }
  }

  const panels = [...new Set(values.map((v) => v.panel))];
  const abnormalCount = values.filter((v) => v.flag === 'high' || v.flag === 'low').length;

  return {
    engine: 'local-ocr-v2',
    panelName: panels.join(', ') || 'General Lab Report',
    values,
    abnormalCount,
    summary: values.length
      ? `Extracted ${values.length} lab parameter(s)${abnormalCount ? ` (${abnormalCount} outside reference range)` : ' (all within reference range)'}.`
      : 'No standard numeric lab biomarkers auto-detected. You can review or add values manually.',
    rawTextPreview: text.slice(0, 2000),
  };
};

export const runLocalLabOcrForRecord = async (recordId) => {
  const record = await MedicalRecord.findById(recordId);
  if (!record || !record.fileKey) return null;

  record.ocrStatus = 'processing';
  record.ocrError = '';
  await record.save();

  try {
    const { buffer, contentType } = await storage.getObjectBuffer(record.fileKey);
    const mime = record.mimeType || contentType || '';
    let rawText = '';

    if (mime.includes('pdf') || record.fileKey.toLowerCase().endsWith('.pdf')) {
      rawText = extractTextFromPdfBuffer(buffer);
    } else if (mime.startsWith('image/')) {
      rawText = await extractTextFromImageBuffer(buffer);
    }

    const parsed = parseLabValuesFromText(rawText);
    record.extractedValues = parsed;
    record.ocrStatus = 'completed';
    record.ocrProcessedAt = new Date();
    await record.save();
    return parsed;
  } catch (error) {
    logger.warn('Local Lab OCR failed', { recordId, error: error.message });
    record.ocrStatus = 'failed';
    record.ocrError = error.message || 'OCR extraction failed';
    await record.save();
    return null;
  }
};

export const enqueueLabOcr = (recordId) => {
  setImmediate(() => {
    runLocalLabOcrForRecord(recordId).catch((err) => {
      logger.warn('Async Lab OCR background error', { recordId, error: err.message });
    });
  });
};

export const getPatientLabTrends = async (patientId) => {
  const labRecords = await MedicalRecord.find({
    patient: patientId,
    type: 'Lab',
    ocrStatus: 'completed',
    'extractedValues.values.0': { $exists: true },
  })
    .select('_id title createdAt extractedValues')
    .sort({ createdAt: 1 })
    .lean();

  const seriesByKey = {};
  for (const rec of labRecords) {
    const vals = rec.extractedValues?.values || [];
    for (const item of vals) {
      if (!Number.isFinite(Number(item.numericValue))) continue;
      if (!seriesByKey[item.key]) {
        seriesByKey[item.key] = {
          key: item.key,
          name: item.name,
          panel: item.panel,
          unit: item.unit,
          refLow: item.refLow,
          refHigh: item.refHigh,
          referenceRange: item.referenceRange,
          points: [],
        };
      }
      seriesByKey[item.key].points.push({
        recordId: rec._id,
        title: rec.title || 'Lab Report',
        date: rec.createdAt,
        value: Number(item.numericValue),
        flag: item.flag,
      });
    }
  }

  return Object.values(seriesByKey);
};
