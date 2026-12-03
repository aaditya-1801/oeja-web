import crypto from 'node:crypto';
import PDFDocument from 'pdfkit';
import { ABDM_FHIR_MAP } from '../../constants/vault.js';

export const renderSummaryPdfBuffer = ({ title, subtitle, lines = [], footer = '' }) =>
  new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 50 });
    const chunks = [];
    doc.on('data', (c) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    doc.fontSize(18).fillColor('#0047ab').text('Oeja SwasthSetu — Health Record', { align: 'left' });
    doc.moveDown(0.3);
    doc.fontSize(14).fillColor('#0a1628').text(title || 'Health Record');
    if (subtitle) {
      doc.fontSize(10).fillColor('#49617f').text(subtitle);
    }
    doc.moveDown(0.8);
    doc.moveTo(50, doc.y).lineTo(545, doc.y).strokeColor('#cfe0f3').stroke();
    doc.moveDown(0.8);

    doc.fontSize(11).fillColor('#1d2433');
    for (const line of lines) {
      doc.text(String(line || ''), { lineGap: 4 });
      doc.moveDown(0.2);
    }

    if (footer) {
      doc.moveDown(1.5);
      doc.fontSize(9).fillColor('#60748f').text(footer);
    }

    doc.end();
  });

/**
 * Builds an ABDM-compliant FHIR R4 Bundle for an eligible Vault record (M2 HIP).
 */
export const buildFhirBundleForVaultRecord = ({
  record,
  patient,
  patientName = '',
  attachmentBuffer = null,
  hiTypeOverride = '',
}) => {
  const sourceKey =
    record.source === 'care' && hiTypeOverride === 'OPConsultation'
      ? 'care_consult'
      : record.source;
  const mapping = ABDM_FHIR_MAP[sourceKey] || ABDM_FHIR_MAP.upload;
  const hiType = hiTypeOverride || record.abhaSync?.hiType || mapping.hiType || 'HealthDocumentRecord';
  const fhirResourceType =
    hiType === 'DiagnosticReport'
      ? 'DiagnosticReport'
      : hiType === 'Prescription'
        ? 'MedicationRequest'
        : hiType === 'OPConsultation'
          ? 'Composition'
          : 'DocumentReference';
  const resourceId = `${fhirResourceType.toLowerCase()}-${crypto.randomBytes(6).toString('hex')}`;
  const nowIso = (record.createdAt ? new Date(record.createdAt) : new Date()).toISOString();

  const attachment = attachmentBuffer
    ? {
        contentType: record.mimeType || 'application/pdf',
        data: attachmentBuffer.toString('base64'),
        title: record.title || `${record.type}-${record._id}`,
      }
    : {
        contentType: record.mimeType || 'application/pdf',
        title: record.title || `${record.type}-${record._id}`,
      };

  const resource = {
    resourceType: fhirResourceType,
    id: resourceId,
    status: fhirResourceType === 'DocumentReference' ? 'current' : 'final',
    type: {
      text: hiType,
    },
    subject: {
      display: patientName || 'Oeja Patient',
      identifier: {
        system: 'https://healthid.abdm.gov.in',
        value: patient?.abhaAddress || patient?.abhaNumber || String(patient?._id || ''),
      },
    },
    date: nowIso,
    description: record.notes || record.diagnosis || record.title || hiType,
    ...(fhirResourceType === 'DiagnosticReport'
      ? { conclusion: record.diagnosis || record.notes || record.title, presentedForm: [attachment] }
      : { content: [{ attachment }] }),
  };

  return {
    hiType,
    fhirResourceType,
    fhirResourceId: resourceId,
    bundle: {
      resourceType: 'Bundle',
      id: `oeja-bundle-${record._id}`,
      type: 'document',
      timestamp: nowIso,
      meta: {
        profile: ['https://nrces.in/ndhm/fhir/r4/StructureDefinition/DocumentBundle'],
      },
      entry: [
        {
          fullUrl: `urn:uuid:${resourceId}`,
          resource,
        },
      ],
    },
  };
};

/**
 * Maps an incoming FHIR R4 Bundle (M3 HIU) to a Vault record type, title, notes, and binary PDF/file buffer.
 */
export const parseIncomingAbdmFhirBundle = async ({
  bundle,
  sourceHipName = 'ABDM Partner Hospital',
}) => {
  const entries = Array.isArray(bundle?.entry) ? bundle.entry : [];
  const primary = entries.find((e) => e?.resource)?.resource || {};
  const hiType = primary.type?.text || primary.resourceType || 'HealthDocumentRecord';

  let vaultType = 'Report';
  if (/prescription|medication/i.test(hiType)) vaultType = 'Prescription';
  else if (/discharge/i.test(hiType)) vaultType = 'Discharge';
  else if (/lab|diagnostic/i.test(hiType)) vaultType = 'Lab';

  const title =
    primary.content?.[0]?.attachment?.title ||
    primary.presentedForm?.[0]?.title ||
    `${hiType} — ${sourceHipName}`;
  const notes = primary.conclusion || primary.description || `Fetched via ABDM from ${sourceHipName}`;

  // Extract inline base64 attachment if present
  const inlineAttachment =
    primary.presentedForm?.[0]?.data
      ? primary.presentedForm[0]
      : primary.content?.[0]?.attachment?.data
        ? primary.content[0].attachment
        : null;

  if (inlineAttachment?.data) {
    const buffer = Buffer.from(inlineAttachment.data, 'base64');
    const mimeType =
      inlineAttachment.contentType && ['application/pdf', 'image/jpeg', 'image/png'].includes(inlineAttachment.contentType)
        ? inlineAttachment.contentType
        : 'application/pdf';
    return { vaultType, hiType, title, notes, buffer, mimeType };
  }

  // Generate a clean human-readable PDF from structured FHIR JSON when no binary attachment was attached
  const lines = [
    `Source Hospital (HIP): ${sourceHipName}`,
    `ABDM Health Information Type: ${hiType}`,
    `Bundle Timestamp: ${bundle?.timestamp || new Date().toISOString()}`,
    '',
    'Clinical Summary:',
    notes,
  ];
  if (Array.isArray(primary.note)) {
    for (const n of primary.note) {
      if (n?.text) lines.push(`- ${n.text}`);
    }
  }
  const buffer = await renderSummaryPdfBuffer({
    title,
    subtitle: `Fetched via ABDM HIU (M3) from ${sourceHipName}`,
    lines,
    footer: 'Decrypted and stored privately in Oeja Vault with patient consent.',
  });

  return {
    vaultType,
    hiType,
    title,
    notes,
    buffer,
    mimeType: 'application/pdf',
  };
};
