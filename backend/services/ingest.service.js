/**
 * ingest.service.js
 * Ingest pipeline: checks uploaded files, unpacks zip files with traversal/zip-bomb protection,
 * detects file type via content bytes, computes sha256, populates ScanItem facts, and triggers routing.
 */

import path from 'path';
import AdmZip from 'adm-zip';
import storageService from './storage.service.js';
import detectorService from './detector.service.js';
import routerService from './router.service.js';
import ScanCase from '../models/ScanCase.js';
import ScanItem from '../models/ScanItem.js';

export class IngestService {
  /**
   * Process ingestion for a case after upload-complete
   * @param {string} caseId
   */
  static async processCase(caseId) {
    const scanCase = await ScanCase.findById(caseId);
    if (!scanCase) throw new Error(`ScanCase ${caseId} not found`);

    scanCase.status = 'uploaded';
    await scanCase.save();

    const items = await ScanItem.find({ case: scanCase._id });
    if (!items || items.length === 0) {
      scanCase.status = 'rejected';
      scanCase.rejectionReason = 'No files received for ingestion';
      await scanCase.save();
      return { status: 'rejected', error: scanCase.rejectionReason };
    }

    const processedItems = [];

    for (const item of items) {
      const buffer = await storageService.readFile(item.bucket, item.fileKey);

      // Check if file is a zip archive
      const isZip =
        buffer.length >= 4 &&
        buffer[0] === 0x50 &&
        buffer[1] === 0x4b &&
        (buffer[2] === 0x03 || buffer[2] === 0x05);

      if (isZip) {
        // Safely unpack zip with zip-bomb and directory traversal protection
        const unzippedItems = await this.unpackZip(scanCase, buffer, item.originalFilename);
        processedItems.push(...unzippedItems);
        // Remove the raw zip item placeholder
        await ScanItem.findByIdAndDelete(item._id);
        await storageService.deleteFile(item.bucket, item.fileKey);
      } else {
        // Single file processing
        const sha256 = storageService.computeHash(buffer);
        const detection = detectorService.detect(buffer, item.originalFilename);

        if (detection.isForbidden) {
          scanCase.status = 'rejected';
          scanCase.rejectionReason = detection.error;
          await scanCase.save();
          return { status: 'rejected', error: detection.error };
        }

        item.sha256 = sha256;
        item.detectedType = detection.detectedType;
        item.facts = detection.facts;
        await item.save();
        processedItems.push(item);
      }
    }

    if (processedItems.length === 0) {
      scanCase.status = 'rejected';
      scanCase.rejectionReason = 'No valid files could be extracted or processed';
      await scanCase.save();
      return { status: 'rejected', error: scanCase.rejectionReason };
    }

    // Move to 'detected'
    scanCase.status = 'detected';
    await scanCase.save();

    // Trigger Rule Engine / Router
    const routingResult = await routerService.routeCase(scanCase, processedItems);
    return routingResult;
  }

  /**
   * Safe Zip Unpacking
   */
  static async unpackZip(scanCase, zipBuffer, zipFilename) {
    const zip = new AdmZip(zipBuffer);
    const zipEntries = zip.getEntries();

    const MAX_ENTRIES = 500;
    const MAX_TOTAL_UNCOMPRESSED_BYTES = 300 * 1024 * 1024; // 300MB

    if (zipEntries.length > MAX_ENTRIES) {
      throw new Error(`Zip-bomb protection: archive contains ${zipEntries.length} entries (maximum allowed: ${MAX_ENTRIES})`);
    }

    let totalBytes = 0;
    const newItems = [];

    for (const entry of zipEntries) {
      if (entry.isDirectory) continue;

      // Zip traversal protection
      const entryName = entry.entryName;
      if (entryName.includes('..') || path.isAbsolute(entryName)) {
        throw new Error(`Directory traversal protection triggered by zip entry: ${entryName}`);
      }

      totalBytes += entry.header.size;
      if (totalBytes > MAX_TOTAL_UNCOMPRESSED_BYTES) {
        throw new Error('Zip-bomb protection: uncompressed size exceeded 300MB limit');
      }

      const fileBuffer = entry.getData();
      const sha256 = storageService.computeHash(fileBuffer);
      const detection = detectorService.detect(fileBuffer, entryName);

      if (detection.isForbidden) {
        throw new Error(`Forbidden file detected in zip archive: ${entryName}`);
      }

      const fileKey = `quarantine/${scanCase.caseNo}/${Date.now()}-${path.basename(entryName)}`;
      await storageService.saveFile(storageService.buckets.UPLOADS, fileKey, fileBuffer);

      const newItem = new ScanItem({
        case: scanCase._id,
        fileKey,
        bucket: storageService.buckets.UPLOADS,
        originalFilename: path.basename(entryName),
        sizeBytes: fileBuffer.length,
        sha256,
        detectedType: detection.detectedType,
        facts: detection.facts,
      });
      await newItem.save();
      newItems.push(newItem);
    }

    return newItems;
  }
}

export default IngestService;
