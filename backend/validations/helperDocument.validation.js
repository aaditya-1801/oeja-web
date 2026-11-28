const allowedSignatures = {
  'application/pdf': (buffer) => buffer.subarray(0, 5).toString() === '%PDF-',
  'image/jpeg': (buffer) => buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff,
  'image/png': (buffer) => buffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])),
};

export const hasValidHelperDocumentSignature = (file) => Boolean(
  file?.buffer?.length && allowedSignatures[file.mimetype]?.(file.buffer),
);
